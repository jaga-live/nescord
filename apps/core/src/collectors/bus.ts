import { randomBytes } from 'node:crypto';
import type { Logger } from '@nescord/rest';
import type { GuildMessageDto, InteractionDto } from '@nescord/ws';
import { commandSender, type RedisClientLike } from '../cache/redis-store';
import type { InteractionCallback } from '../interactions';

/** A message wait, known to every pod so any of them can route a message to it. */
export interface MessageWait {
  pod: string;
  /** The wait's id on its pod. */
  id: string;
  channelId: string;
  userId?: string;
  /** Epoch ms when the wait times out. */
  deadline: number;
}

/** What an interaction answer needs to find its interaction. */
export interface InteractionRef {
  id: string;
  token: string;
  applicationId: string;
}

export type BusMessage =
  /**
   * A click or submit for a wait on the receiving pod. `from` names the pod
   * that holds the interaction's HTTP request, which sends the first answer.
   */
  | { t: 'interaction'; id: string; interaction: InteractionDto; from?: string }
  /** A message for a wait on the receiving pod. */
  | { t: 'message'; id: string; message: GuildMessageDto }
  /** The first answer to an interaction whose HTTP request the receiving pod holds. */
  | { t: 'answer'; interaction: InteractionRef; body: InteractionCallback }
  /** Broadcast: a message wait started. */
  | { t: 'wait'; wait: MessageWait }
  /** Broadcast: a message wait ended. */
  | { t: 'end'; pod: string; id: string };

/**
 * How pods reach each other. Redis is the only real implementation; the
 * interface lets tests run several pods in one process.
 */
export interface CollectorBus {
  /** Random per process; names the pod's channel and goes into custom ids. */
  readonly podId: string;
  /** Subscribes this pod's channel and the broadcast channel. */
  start(receive: (message: BusMessage) => void): Promise<void>;
  /** Sends to one pod; false when no pod received it (the pod is gone). */
  send(pod: string, message: BusMessage): Promise<boolean>;
  /** Stores a message wait and tells every pod about it. */
  addMessageWait(wait: MessageWait): Promise<void>;
  /** Removes a message wait and tells every pod. */
  removeMessageWait(pod: string, id: string): Promise<void>;
  /** Every stored message wait, read once at start; drops ones long past their deadline. */
  messageWaits(): Promise<MessageWait[]>;
  close(): Promise<void>;
}

interface Subscriber {
  on?: (event: string, listener: (...args: string[]) => void) => unknown;
  connect?: () => Promise<unknown>;
  subscribe: (
    channels: string | string[],
    listener?: (message: string) => void,
  ) => unknown;
  close?: () => Promise<unknown>;
  quit?: () => Promise<unknown>;
}

/** Waits of a pod that crashed stay in the hash; a starting pod removes them after this. */
const STALE_MS = 60_000;

/**
 * Each pod subscribes to its own channel and one broadcast channel. Message
 * waits are also kept in one hash so a pod that starts later learns them.
 * Works with `redis` (node-redis) and `ioredis` clients; pub/sub needs a
 * second connection, made with `client.duplicate()`.
 */
export class RedisBus implements CollectorBus {
  /** 11 characters, so custom ids keep most of Discord's 100 for your own names. */
  readonly podId = randomBytes(8).toString('base64url');

  private readonly command: (args: string[]) => Promise<unknown>;
  private subscriber?: Subscriber;

  constructor(
    private readonly client: RedisClientLike,
    private readonly prefix: string,
    private readonly logger: Logger,
  ) {
    this.command = commandSender(client);
  }

  async start(receive: (message: BusMessage) => void): Promise<void> {
    const source = this.client as {
      call?: unknown;
      duplicate?: () => Subscriber;
    };

    if (typeof source.duplicate !== 'function') {
      throw new TypeError(
        'collectors.client needs a client from the "redis" or "ioredis" package',
      );
    }

    const channels = [this.channel(this.podId), this.broadcastChannel];
    const received = (text: string) => {
      const message = parse(text);

      if (message) {
        receive(message);
      } else {
        this.logger.warn('collector message ignored', { length: text.length });
      }
    };
    const subscriber = source.duplicate();

    this.subscriber = subscriber;

    if (typeof source.call === 'function') {
      // ioredis: one 'message' event for every channel; connects on its own.
      subscriber.on?.('message', (_channel, text) => received(text));
      await subscriber.subscribe(channels);
    } else {
      await subscriber.connect?.();
      await subscriber.subscribe(channels, received);
    }
  }

  async send(pod: string, message: BusMessage): Promise<boolean> {
    const receivers = await this.command([
      'PUBLISH',
      this.channel(pod),
      JSON.stringify(message),
    ]);

    return Number(receivers) > 0;
  }

  async addMessageWait(wait: MessageWait): Promise<void> {
    await this.command([
      'HSET',
      this.waitsKey,
      `${wait.pod}.${wait.id}`,
      JSON.stringify(wait),
    ]);
    await this.publish({ t: 'wait', wait });
  }

  async removeMessageWait(pod: string, id: string): Promise<void> {
    await this.command(['HDEL', this.waitsKey, `${pod}.${id}`]);
    await this.publish({ t: 'end', pod, id });
  }

  async messageWaits(): Promise<MessageWait[]> {
    const reply = await this.command(['HGETALL', this.waitsKey]);
    // RESP2 gives [field, value, ...]; RESP3 clients give an object.
    const values = Array.isArray(reply)
      ? reply.filter((_, i) => i % 2 === 1)
      : Object.values((reply ?? {}) as Record<string, unknown>);
    const waits: MessageWait[] = [];
    const stale: string[] = [];

    for (const value of values) {
      const wait = parseJson(String(value)) as MessageWait | null | undefined;

      if (!wait?.pod || !wait.id) {
        continue;
      }

      if (wait.deadline < Date.now() - STALE_MS) {
        stale.push(`${wait.pod}.${wait.id}`);
      } else {
        waits.push(wait);
      }
    }

    if (stale.length) {
      await this.command(['HDEL', this.waitsKey, ...stale]);
    }

    return waits;
  }

  /** Closes the subscriber connection; your own client stays open. */
  async close(): Promise<void> {
    const subscriber = this.subscriber;

    this.subscriber = undefined;

    if (subscriber?.close) {
      await subscriber.close();
    } else {
      await subscriber?.quit?.();
    }
  }

  private async publish(message: BusMessage): Promise<void> {
    await this.command([
      'PUBLISH',
      this.broadcastChannel,
      JSON.stringify(message),
    ]);
  }

  private get waitsKey(): string {
    return `${this.prefix}message-waits`;
  }

  private get broadcastChannel(): string {
    return `${this.prefix}pods`;
  }

  private channel(pod: string): string {
    return `${this.prefix}pod:${pod}`;
  }
}

/** JSON from Redis; anything else on the channel or in the hash must not throw. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const TYPES = new Set(['interaction', 'message', 'answer', 'wait', 'end']);

function parse(text: string): BusMessage | undefined {
  const message = parseJson(text) as BusMessage | null | undefined;

  return message && TYPES.has(message.t) ? message : undefined;
}
