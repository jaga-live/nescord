import { randomBytes } from 'node:crypto';
import type { Logger } from '@nescord/rest';
import type { GuildMessageDto, InteractionDto } from '@nescord/ws';
import { parseDuration, type Duration } from '../cache/duration';
import { toMessage, type ReplyBody } from '../commands/context';
import type { InteractionCallback } from '../interactions';
import type {
  BusMessage,
  CollectorBus,
  InteractionRef,
  MessageWait,
} from './bus';

export interface CollectOptions<T> {
  /** How long to wait. Default `'60s'`. */
  timeout?: Duration;
  /**
   * Decides who may answer. Runs on the replica that is waiting. A click or
   * submit it rejects gets the `denied` answer and the wait goes on.
   */
  filter?: (value: T) => boolean | Promise<boolean>;
}

export interface AwaitComponentOptions extends CollectOptions<InteractionDto> {
  /** Only this user's clicks; anyone's when omitted. */
  userId?: string;
}

export interface AwaitModalOptions extends CollectOptions<InteractionDto> {
  /** Only this user's submit; anyone's when omitted. */
  userId?: string;
}

export interface AwaitMessageOptions extends CollectOptions<GuildMessageDto> {
  channelId: string;
  /** Only this author's message; anyone's (but bots') when omitted. */
  userId?: string;
}

/**
 * A wait for a click or a modal submit: a promise of the interaction (`null`
 * on timeout) that also makes the custom ids that lead to it.
 */
export interface InteractionWait extends Promise<InteractionDto | null> {
  /**
   * A custom id for a button, select menu or modal that resolves this wait.
   * The interaction it resolves with has `data.customId` set back to `name`,
   * so several buttons can share one wait. `name` can be up to 75 characters.
   * @example { type: 2, label: 'Yes', custom_id: wait.customId('yes') }
   */
  customId(name?: string): string;
}

/** What nescord answers a click or submit with on its own; `null` stays silent. */
export type CollectorAnswer =
  ReplyBody | ((interaction: InteractionDto) => ReplyBody) | null;

export interface CollectorsDeps {
  /** Answers an interaction (`bot.respond`, which relays answers to the replica holding an HTTP request). */
  respond(
    interaction: InteractionDto,
    body: InteractionCallback,
  ): Promise<unknown>;
  /** Sends another replica's answer to an interaction whose HTTP request this one holds. */
  answerHere?(
    interaction: InteractionRef,
    body: InteractionCallback,
  ): Promise<unknown>;
  /** True while this replica holds the interaction's HTTP request. */
  holds?(interactionId: string): boolean;
  logger: Logger;
  /** Set when the process is one of several replicas: waits then need the bus. */
  shared: boolean;
  bus?: CollectorBus;
  /** For a click or submit whose wait is over. */
  expired?: CollectorAnswer;
  /** For a click or submit the wait's `userId` or `filter` turned down. */
  denied?: CollectorAnswer;
}

type Kind = 'component' | 'modal' | 'message';

interface Waiter {
  id: string;
  kind: Kind;
  accepts(value: never): boolean | Promise<boolean>;
  timer: NodeJS.Timeout;
  resolve(value: unknown): void;
}

const COMPONENT = 3;
const MODAL_SUBMIT = 5;
const DEFAULT_TIMEOUT = '60s';
const MAX_CUSTOM_ID = 100;
/** `name#nc.<pod>.<wait>`: the pod that waits and the wait's id on it. */
const WAIT_ID = /^(.*)#nc\.([\w-]+)\.([0-9a-z]+)$/s;
/** How long a relayed interaction remembers which replica holds its HTTP request. */
const ORIGIN_MS = 15 * 60_000;
const DEFAULT_EXPIRED: ReplyBody = {
  content: 'This has expired. Run the command again.',
  ephemeral: true,
};
const DEFAULT_DENIED: ReplyBody = {
  content: "This isn't for you.",
  ephemeral: true,
};

/**
 * Plain-`await` waits for a click, a modal submit or a message. The code
 * that awaits runs once, on the replica that started it. A click finds its
 * replica from the custom id nescord generated; a message finds it through
 * the message waits every replica knows (the bus tells them).
 */
export class Collectors {
  /** Names this process in custom ids; the bus's id when there is one. */
  readonly podId: string;

  private readonly waits = new Map<string, Waiter>();
  /** Message waits of every replica (this one too), by channel and `pod.id`. */
  private readonly byChannel = new Map<string, Map<string, MessageWait>>();
  /** Interaction id → the replica holding its HTTP request, for the first answer. */
  private readonly origins = new Map<string, { pod: string; until: number }>();
  private readonly cleanups = new Set<Promise<void>>();
  private sequence = 0;
  private idle?: () => void;
  private closed = false;

  constructor(private readonly deps: CollectorsDeps) {
    this.podId = deps.bus?.podId ?? randomBytes(8).toString('base64url');
  }

  /** True when this process can reach waits held by other replicas. */
  get connected(): boolean {
    return Boolean(this.deps.bus);
  }

  /** Open waits on this replica. */
  get size(): number {
    return this.waits.size;
  }

  async start(): Promise<void> {
    const { bus } = this.deps;

    if (!bus) {
      return;
    }

    await bus.start((message) => void this.receive(message));

    for (const wait of await bus.messageWaits()) {
      if (wait.pod !== this.podId) {
        this.index(wait);
      }
    }
  }

  /**
   * Resolves once every open wait has finished, or after `ms`. A stopping
   * worker calls it after it stops taking events: clicks still reach it
   * through the bus, so waits started just before a deploy can finish.
   */
  async drain(ms: number): Promise<void> {
    if (!this.waits.size || ms <= 0) {
      return;
    }

    let timer: NodeJS.Timeout | undefined;

    await Promise.race([
      new Promise<void>((resolve) => (this.idle = resolve)),
      new Promise<void>((resolve) => (timer = setTimeout(resolve, ms))),
    ]);
    clearTimeout(timer);
    this.idle = undefined;
  }

  /** Resolves every open wait with `null`, so awaiting code can finish, and leaves the bus. */
  async close(): Promise<void> {
    this.closed = true;

    for (const waiter of [...this.waits.values()]) {
      this.finish(waiter, null);
    }

    await Promise.all(this.cleanups);
    await this.deps.bus?.close();
  }

  /** Waits for a click on a button or select menu that carries one of `wait.customId(...)`. */
  awaitComponent(options: AwaitComponentOptions = {}): InteractionWait {
    return this.interactionWait('component', COMPONENT, options);
  }

  /** Waits for the submit of a modal shown with `custom_id: wait.customId(...)`. */
  awaitModal(options: AwaitModalOptions = {}): InteractionWait {
    return this.interactionWait('modal', MODAL_SUBMIT, options);
  }

  /** Resolves with the next message in the channel, or `null` on timeout. */
  awaitMessage(options: AwaitMessageOptions): Promise<GuildMessageDto | null> {
    const timeout = this.check(options);
    const { channelId, userId } = options;
    const id = this.nextId();
    const result = this.wait<GuildMessageDto>(
      id,
      'message',
      timeout,
      options,
      (m) => m.channelId === channelId && (!userId || m.authorId === userId),
    );

    if (!this.waits.has(id)) {
      return result;
    }

    const wait: MessageWait = {
      pod: this.podId,
      id,
      channelId,
      ...(userId && { userId }),
      deadline: Date.now() + timeout,
    };

    this.index(wait);
    this.deps.bus?.addMessageWait(wait).catch((err) => {
      // Other replicas would never send it a message: end it now.
      this.deps.logger.error('collector wait could not be shared', { err });
      this.end(id);
    });

    return result;
  }

  readonly onInteraction = (i: InteractionDto): Promise<void> | undefined => {
    const target =
      (i.type === COMPONENT || i.type === MODAL_SUBMIT) &&
      parseWaitId(i.data?.customId);

    if (!target) {
      return;
    }

    if (target.pod === this.podId) {
      return this.receiveInteraction(target.id, i);
    }

    return this.forwardInteraction(target.pod, target.id, i);
  };

  readonly onMessage = (m: GuildMessageDto): Promise<void> | undefined => {
    const waits = m.channelId ? this.byChannel.get(m.channelId) : undefined;

    if (!waits || m.author?.bot) {
      return;
    }

    const now = Date.now();
    const sends: Array<Promise<void>> = [];

    for (const wait of [...waits.values()]) {
      if (wait.pod === this.podId) {
        sends.push(this.receiveMessage(wait.id, m));
      } else if (wait.deadline <= now) {
        this.unindex(wait.pod, wait.id);
      } else if (!wait.userId || wait.userId === m.authorId) {
        sends.push(this.forwardMessage(wait, m));
      }
    }

    return Promise.all(sends).then(() => undefined);
  };

  /**
   * Sends the first answer to the replica holding the interaction's HTTP
   * request, when the interaction came from one. False when there is none
   * (answer it here) or it could not be reached.
   */
  async relay(
    interaction: InteractionRef,
    body: InteractionCallback,
  ): Promise<boolean> {
    const origin = this.origins.get(interaction.id);
    const { bus } = this.deps;

    if (!origin || !bus) {
      return false;
    }

    this.origins.delete(interaction.id);

    const { id, token, applicationId } = interaction;

    return bus
      .send(origin.pod, {
        t: 'answer',
        interaction: { id, token, applicationId },
        body,
      })
      .catch((err) => {
        this.deps.logger.warn('collector answer not relayed', { err });

        return false;
      });
  }

  private interactionWait(
    kind: Kind,
    type: number,
    options: AwaitComponentOptions,
  ): InteractionWait {
    const timeout = this.check(options);
    const { userId } = options;
    const id = this.nextId();
    const result = this.wait<InteractionDto>(
      id,
      kind,
      timeout,
      options,
      (i) => i.type === type && (!userId || i.user?.id === userId),
    );

    return Object.assign(result, {
      customId: (name = '') => waitId(name, this.podId, id),
    });
  }

  /** Validates options; returns the timeout in ms. */
  private check(options: CollectOptions<never>): number {
    const timeout = parseDuration(options.timeout ?? DEFAULT_TIMEOUT);

    if (!(timeout > 0)) {
      throw new RangeError('collector timeout must be above 0');
    }

    if (this.deps.shared && !this.deps.bus) {
      throw new Error(
        'Waiting for clicks and messages on a worker needs collectors.client: a connected redis or ioredis client, so the replica that waits is the one that gets the event',
      );
    }

    return timeout;
  }

  private nextId(): string {
    return (++this.sequence).toString(36);
  }

  private wait<T>(
    id: string,
    kind: Kind,
    timeout: number,
    options: CollectOptions<T>,
    matches: (value: T) => boolean,
  ): Promise<T | null> {
    if (this.closed) {
      return Promise.resolve(null);
    }

    return new Promise<T | null>((resolve) => {
      const waiter: Waiter = {
        id,
        kind,
        accepts: ((value: T) =>
          matches(value) && (options.filter?.(value) ?? true)) as never,
        timer: setTimeout(() => this.finish(waiter, null), timeout),
        resolve: resolve as (value: unknown) => void,
      };

      this.waits.set(id, waiter);
    });
  }

  private end(id: string): void {
    const waiter = this.waits.get(id);

    if (waiter) {
      this.finish(waiter, null);
    }
  }

  /** Ends a wait; false when it had already ended. */
  private finish(waiter: Waiter, value: unknown): boolean {
    if (this.waits.get(waiter.id) !== waiter) {
      return false;
    }

    this.waits.delete(waiter.id);
    clearTimeout(waiter.timer);

    if (waiter.kind === 'message') {
      this.unindex(this.podId, waiter.id);
      this.track(this.deps.bus?.removeMessageWait(this.podId, waiter.id));
    }

    waiter.resolve(value);

    if (!this.waits.size) {
      this.idle?.();
    }

    return true;
  }

  /** Keeps a bus write so `close` can wait for it; logs instead of throwing. */
  private track(write: Promise<void> | undefined): void {
    if (!write) {
      return;
    }

    const done: Promise<void> = write
      .catch((err) =>
        this.deps.logger.warn('collector wait not removed', { err }),
      )
      .finally(() => this.cleanups.delete(done));

    this.cleanups.add(done);
  }

  private async accepts(waiter: Waiter, value: unknown): Promise<boolean> {
    return Promise.resolve()
      .then(() => waiter.accepts(value as never))
      .then(Boolean)
      .catch((err) => {
        this.deps.logger.error('collector filter failed', { err });

        return false;
      });
  }

  private async receiveInteraction(
    id: string,
    i: InteractionDto,
  ): Promise<void> {
    const waiter = this.waits.get(id);

    if (!waiter || waiter.kind === 'message') {
      return this.answer(i, this.deps.expired, DEFAULT_EXPIRED);
    }

    if (!(await this.accepts(waiter, i))) {
      return this.answer(i, this.deps.denied, DEFAULT_DENIED);
    }

    const name = parseWaitId(i.data.customId)?.name ?? '';

    // A second click can pass the filter while the first is finishing.
    if (!this.finish(waiter, { ...i, data: { ...i.data, customId: name } })) {
      return this.answer(i, this.deps.expired, DEFAULT_EXPIRED);
    }
  }

  private async receiveMessage(id: string, m: GuildMessageDto): Promise<void> {
    const waiter = this.waits.get(id);

    if (waiter?.kind === 'message' && (await this.accepts(waiter, m))) {
      this.finish(waiter, m);
    }
  }

  private async forwardInteraction(
    pod: string,
    id: string,
    i: InteractionDto,
  ): Promise<void> {
    const { bus, holds } = this.deps;
    // The replica that waits answers; it needs this one when it holds the HTTP request.
    const from = holds?.(i.id) ? this.podId : undefined;
    const sent = bus
      ? await bus
          .send(pod, { t: 'interaction', id, interaction: i, from })
          .catch((err) => {
            this.deps.logger.warn('collector click not forwarded', { err });

            return false;
          })
      : false;

    // No receiver: that replica restarted, so its waits are gone.
    if (!sent) {
      await this.answer(i, this.deps.expired, DEFAULT_EXPIRED);
    }
  }

  private async forwardMessage(
    wait: MessageWait,
    m: GuildMessageDto,
  ): Promise<void> {
    const sent = await this.deps
      .bus!.send(wait.pod, { t: 'message', id: wait.id, message: m })
      .catch((err) => {
        this.deps.logger.warn('collector message not forwarded', { err });

        return false;
      });

    if (!sent) {
      this.unindex(wait.pod, wait.id);
    }
  }

  private async receive(message: BusMessage): Promise<void> {
    switch (message.t) {
      case 'interaction':
        if (message.from) {
          this.remember(message.interaction.id, message.from);
        }

        return this.receiveInteraction(message.id, message.interaction);
      case 'message':
        return this.receiveMessage(message.id, message.message);
      case 'answer':
        await this.deps
          .answerHere?.(message.interaction, message.body)
          .catch((err) =>
            this.deps.logger.warn('relayed answer failed', { err }),
          );

        return;
      case 'wait':
        if (message.wait.pod !== this.podId) {
          this.index(message.wait);
        }

        return;
      case 'end':
        this.unindex(message.pod, message.id);
    }
  }

  private remember(interactionId: string, pod: string): void {
    const now = Date.now();

    for (const [id, origin] of this.origins) {
      if (origin.until > now) {
        break;
      }

      this.origins.delete(id);
    }

    this.origins.set(interactionId, { pod, until: now + ORIGIN_MS });
  }

  private index(wait: MessageWait): void {
    const waits = this.byChannel.get(wait.channelId) ?? new Map();

    waits.set(`${wait.pod}.${wait.id}`, wait);
    this.byChannel.set(wait.channelId, waits);
  }

  private unindex(pod: string, id: string): void {
    const key = `${pod}.${id}`;

    for (const [channelId, waits] of this.byChannel) {
      if (waits.delete(key)) {
        if (!waits.size) {
          this.byChannel.delete(channelId);
        }

        return;
      }
    }
  }

  private async answer(
    i: InteractionDto,
    answer: CollectorAnswer | undefined,
    fallback: ReplyBody,
  ): Promise<void> {
    if (answer === null) {
      return;
    }

    const body =
      typeof answer === 'function' ? answer(i) : (answer ?? fallback);

    await this.deps
      .respond(i, { type: 4, data: toMessage(body, true) })
      .catch((err) =>
        this.deps.logger.warn('collector answer failed', { err }),
      );
  }
}

function waitId(name: string, pod: string, id: string): string {
  const customId = `${name}#nc.${pod}.${id}`;

  if (customId.length > MAX_CUSTOM_ID) {
    throw new RangeError(
      `custom id name too long: ${name.length} characters, at most ${name.length - (customId.length - MAX_CUSTOM_ID)}`,
    );
  }

  return customId;
}

/** The wait a custom id made by `wait.customId` leads to; `undefined` for any other id. */
export function parseWaitId(
  customId: string | undefined,
): { name: string; pod: string; id: string } | undefined {
  const match = customId ? WAIT_ID.exec(customId) : null;

  return match ? { name: match[1], pod: match[2], id: match[3] } : undefined;
}
