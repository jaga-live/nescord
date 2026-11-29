import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { Logger } from '@nescord/rest';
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
   * itself (Discord allows 3 s). Commands then edit the original response.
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
  /** Set once nescord acknowledged the interaction on its own. */
  deferred: boolean;
}

const PING = 1;
const COMMAND = 2;
const AUTOCOMPLETE = 4;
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

    const payload = await Promise.resolve()
      .then(() => JSON.parse(body) as { id?: string; type?: number })
      .catch(() => undefined);

    if (!payload?.id || typeof payload.type !== 'number') {
      return [400];
    }

    if (payload.type === PING) {
      return [200, { type: 1 }];
    }

    const id = payload.id;
    const entry: Pending = { deferred: false };
    const answered = new Promise<InteractionCallback>((resolve) => {
      entry.answer = resolve;
    });
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<InteractionCallback>((resolve) => {
      timer = setTimeout(() => {
        entry.answer = undefined;
        entry.deferred = true;
        resolve(acknowledge(payload.type!));
      }, this.deferAfter);
    });

    this.pending.set(id, entry);
    this.push({ t: 'INTERACTION_CREATE', s: 0, d: payload });

    const response = await Promise.race([answered, late]);

    clearTimeout(timer);
    entry.answer = undefined;

    if (entry.deferred) {
      this.logger.warn('interaction acknowledged automatically', {
        id,
        after: this.deferAfter,
      });
      setTimeout(() => this.pending.delete(id), KEEP_DEFERRED_MS).unref();
    } else {
      this.pending.delete(id);
    }

    return [200, response];
  }

  /**
   * Sends the first answer through the waiting HTTP response. `'http'` when it
   * did, `'deferred'` when nescord already acknowledged it (edit the original
   * response instead), `undefined` when this interaction did not come over HTTP.
   */
  answer(
    id: string,
    body: InteractionCallback,
  ): 'http' | 'deferred' | undefined {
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

    return entry.deferred ? 'deferred' : undefined;
  }

  private verify(signature: string, timestamp: string, body: string): boolean {
    const sig = Buffer.from(signature, 'hex');

    return (
      sig.length === 64 &&
      verify(null, Buffer.from(timestamp + body), this.key, sig)
    );
  }
}

function acknowledge(type: number): InteractionCallback {
  if (type === COMMAND) {
    return { type: 5 };
  }

  if (type === AUTOCOMPLETE) {
    return { type: 8, data: { choices: [] } };
  }

  return { type: 6 };
}
