import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { Logger, RestClient } from '@nescord/rest';
import type { GatewayPacket } from '@nescord/ws';

export interface InteractionsOptions {
  /** Your app's public key from the developer portal. Defaults to the `DISCORD_PUBLIC_KEY` env variable. */
  publicKey?: string;
  /** Path Discord posts to. Default `/interactions`. */
  path?: string;
  /**
   * Port for the `all` role (workers serve it on `split.workerPort`).
   * Default 3000.
   */
  port?: number;
  /**
   * ms to wait for an answer before nescord acknowledges the interaction
   * itself (Discord allows 3 s). Commands then edit the original response,
   * which is private: set `defer` on a slow command whose answer is public.
   * Default 2500.
   */
  deferAfter?: number;
}

/** An interaction response body: `{ type, data }`. */
export interface InteractionCallback {
  type: number;
  data?: unknown;
}

interface Pending {
  answer?: (body: InteractionCallback) => void;
  /** The response type nescord sent when it acknowledged the interaction on its own. */
  acknowledged?: number;
}

/** What `answer` did: sent it in the HTTP response, or found nescord had acknowledged it already. */
export type AnswerResult = 'http' | { acknowledged: number } | undefined;

const PING = 1;
const COMMAND = 2;
const AUTOCOMPLETE = 4;
const EPHEMERAL = 64;
/** How far Discord's signed timestamp may be from this clock, in seconds. */
const MAX_SKEW_S = 5 * 60;
/** DER prefix that turns a raw 32-byte Ed25519 key into SPKI. */
const ED25519_SPKI = Buffer.from('302a300506032b6570032100', 'hex');
const KEEP_DEFERRED_MS = 15 * 60_000;

/**
 * Receives interactions over HTTP (the portal's Interactions Endpoint URL),
 * checks Discord's signature, and hands each one to the same handlers as the
 * gateway's `interactionCreate`. The first answer goes back in the HTTP
 * response; later ones use the webhook API as usual.
 */
export class InteractionEndpoint {
  readonly path: string;

  private readonly key: KeyObject;
  private readonly deferAfter: number;
  private readonly pending = new Map<string, Pending>();
  /** Ids seen in the replay window, oldest first, with when to forget them. */
  private readonly seen = new Map<string, number>();

  constructor(
    options: InteractionsOptions,
    private readonly push: (packet: GatewayPacket) => void,
    private readonly logger: Logger,
  ) {
    const hex = options.publicKey ?? process.env.DISCORD_PUBLIC_KEY;

    if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) {
      throw new Error(
        'interactions needs your app public key (64 hex characters): set DISCORD_PUBLIC_KEY or interactions.publicKey',
      );
    }

    this.key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI, Buffer.from(hex, 'hex')]),
      format: 'der',
      type: 'spki',
    });
    this.path = options.path ?? '/interactions';
    this.deferAfter = options.deferAfter ?? 2500;

    if (!(this.deferAfter >= 0 && this.deferAfter < 3000)) {
      throw new RangeError(
        'interactions.deferAfter must be 0-2999 ms: Discord fails an interaction not answered within 3 s',
      );
    }
  }

  /** Handles one POST; resolves with the HTTP status and JSON body. */
  async handle(
    headers: IncomingHttpHeaders,
    body: string,
  ): Promise<[number, unknown?]> {
    const signature = headers['x-signature-ed25519'];
    const timestamp = headers['x-signature-timestamp'];

    if (
      typeof signature !== 'string' ||
      typeof timestamp !== 'string' ||
      !this.verify(signature, timestamp, body)
    ) {
      return [401];
    }

    // A signed request is valid forever, so only recent ones are accepted.
    if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) <= MAX_SKEW_S)) {
      return [401];
    }

    const payload = await Promise.resolve()
      .then(
        () =>
          JSON.parse(body) as { id?: string; type?: number; message?: unknown },
      )
      .catch(() => undefined);

    if (!payload?.id || typeof payload.type !== 'number') {
      return [400];
    }

    if (payload.type === PING) {
      return [200, { type: 1 }];
    }

    const id = payload.id;

    if (this.replayed(id)) {
      return [400];
    }

    const entry: Pending = {};
    const answered = new Promise<InteractionCallback>((resolve) => {
      entry.answer = resolve;
    });
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<InteractionCallback>((resolve) => {
      timer = setTimeout(() => {
        const ack = acknowledge(payload.type!, Boolean(payload.message));

        entry.answer = undefined;
        entry.acknowledged = ack.type;
        resolve(ack);
      }, this.deferAfter);
    });

    this.pending.set(id, entry);
    this.push({ t: 'INTERACTION_CREATE', s: 0, d: payload });

    const response = await Promise.race([answered, late]);

    clearTimeout(timer);
    entry.answer = undefined;

    if (entry.acknowledged) {
      this.logger.warn(
        'interaction acknowledged automatically: answer faster, or set defer on the command',
        { id, after: this.deferAfter },
      );
      setTimeout(() => this.pending.delete(id), KEEP_DEFERRED_MS).unref();
    } else {
      this.pending.delete(id);
    }

    return [200, response];
  }

  /** True while this process holds the interaction's HTTP request (or acknowledged it). */
  holds(id: string): boolean {
    return this.pending.has(id);
  }

  /**
   * Sends the first answer through the waiting HTTP response. `'http'` when it
   * did, `{ acknowledged }` when nescord already acknowledged it (send the
   * answer with `answerLate`), `undefined` when this interaction did not come
   * over HTTP to this process.
   */
  answer(id: string, body: InteractionCallback): AnswerResult {
    const entry = this.pending.get(id);

    if (!entry) {
      return undefined;
    }

    const send = entry.answer;

    if (send) {
      entry.answer = undefined;
      send(body);

      return 'http';
    }

    return entry.acknowledged
      ? { acknowledged: entry.acknowledged }
      : undefined;
  }

  /** True when this id came before; Discord sends each interaction once. */
  private replayed(id: string): boolean {
    const now = Date.now();

    for (const [key, until] of this.seen) {
      if (until > now) {
        break;
      }

      this.seen.delete(key);
    }

    if (this.seen.has(id)) {
      return true;
    }

    // A timestamp may be MAX_SKEW_S ahead and stays valid MAX_SKEW_S after it.
    this.seen.set(id, now + 2 * MAX_SKEW_S * 1000);

    return false;
  }

  private verify(signature: string, timestamp: string, body: string): boolean {
    const sig = Buffer.from(signature, 'hex');

    return (
      sig.length === 64 &&
      verify(null, Buffer.from(timestamp + body), this.key, sig)
    );
  }
}

/**
 * nescord's own acknowledgement. A command's is private: its answer may be
 * meant for the user alone, and an acknowledgement's visibility can't change.
 */
function acknowledge(type: number, onMessage: boolean): InteractionCallback {
  if (type === AUTOCOMPLETE) {
    return { type: 8, data: { choices: [] } };
  }

  // A component, or a modal opened from one, can leave its message as it is.
  if (onMessage && type !== COMMAND) {
    return { type: 6 };
  }

  return { type: 5, data: { flags: EPHEMERAL } };
}

/**
 * Sends a first answer that came after nescord acknowledged the interaction
 * with `acknowledged`: a message becomes the edit of the "thinking" response
 * or a follow-up, an update edits the clicked message.
 */
export async function answerLate(
  rest: RestClient,
  interaction: { token: string; applicationId: string },
  acknowledged: number,
  body: InteractionCallback,
): Promise<void> {
  const { applicationId, token } = interaction;
  const api = rest.interaction;

  switch (body.type) {
    case 4:
      await (acknowledged === 5
        ? api.editOriginalResponse(applicationId, token, body.data)
        : api.sendFollowup(applicationId, token, body.data));

      return;
    case 7:
      await api.editOriginalResponse(applicationId, token, body.data);

      return;
    case 5:
    case 6:
      return;
    default:
      throw new Error(
        `Too late for a type ${body.type} answer: nescord acknowledged the interaction after interactions.deferAfter`,
      );
  }
}
