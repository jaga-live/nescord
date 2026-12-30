import { REST } from '@discordjs/rest';
import {
  WebSocketManager,
  WebSocketShardEvents,
  WorkerShardingStrategy,
} from '@discordjs/ws';
import { EventType } from './enum/event-type.enum';
import { dispatchNamesFor, type GatewayPacket } from './events';
import { defaultLogger, type Logger } from './logger';

/**
 * GuildMembers and MessageContent are privileged: switch them on under
 * Bot → Privileged Gateway Intents in the Discord developer portal, or the
 * gateway closes the connection with code 4014. Pass your own `intents` to
 * leave them out.
 */
export const DEFAULT_INTENTS =
  (1 << 0) | // Guilds
  (1 << 1) | // GuildMembers
  (1 << 2) | // GuildModeration
  (1 << 6) | // GuildInvites
  (1 << 7) | // GuildVoiceStates
  (1 << 9) | // GuildMessages
  (1 << 10) | // GuildMessageReactions
  (1 << 15); // MessageContent

const INTENTS_HINT =
  'Discord refused the intents (close code 4014): enable Server Members and Message Content under Bot → Privileged Gateway Intents in the developer portal, or pass `intents` without them';

export interface Presence {
  status?: 'online' | 'idle' | 'dnd' | 'invisible';
  since?: number | null;
  afk?: boolean;
  /** `type`: 0 playing, 1 streaming, 2 listening, 3 watching, 4 custom, 5 competing. */
  activities?: Array<{
    name: string;
    type: number;
    url?: string;
    state?: string;
  }>;
}

export interface GatewayOptions {
  token: string;
  intents?: number | number[];
  /** Defaults to Discord's recommended shard count. */
  shardCount?: number;
  /** Shards this process runs. Defaults to all of them. */
  shardIds?: number[];
  /** Run shards in worker threads with this many shards each. Defaults to the main thread. */
  shardsPerWorker?: number | 'all';
  presence?: Presence;
  /** Only pass these events on. Defaults to every event. */
  events?: EventType[];
  logger?: Logger;
}

/** Connects to Discord's gateway and hands every dispatch to `onPacket`. */
export class Gateway {
  readonly manager: WebSocketManager;
  private fatal?: Error;
  private shardCount?: number;

  constructor(
    options: GatewayOptions,
    onPacket: (packet: GatewayPacket) => void,
  ) {
    const logger = options.logger ?? defaultLogger;
    const allowed =
      options.events && !options.events.includes(EventType.Raw)
        ? dispatchNamesFor(options.events)
        : undefined;
    const { shardsPerWorker } = options;

    this.manager = new WebSocketManager({
      token: options.token,
      intents: resolveIntents(options.intents),
      rest: new REST({ version: '10' }).setToken(options.token),
      shardCount: options.shardCount ?? null,
      shardIds: options.shardIds ?? null,
      initialPresence: options.presence
        ? ({ since: null, afk: false, ...options.presence } as never)
        : null,
      ...(shardsPerWorker !== undefined && {
        buildStrategy: (manager: WebSocketManager) =>
          new WorkerShardingStrategy(manager, { shardsPerWorker }),
      }),
    });

    this.manager.on(WebSocketShardEvents.Dispatch, (payload, shardId) => {
      // READY is each shard's first dispatch and carries [shardId, shardCount].
      if (payload.t === 'READY') {
        this.shardCount = (payload.d as { shard?: number[] }).shard?.[1] ?? 1;
      }

      if (allowed && !allowed.has(payload.t)) {
        return;
      }

      onPacket({ t: payload.t, s: shardId, n: this.shardCount, d: payload.d });
    });
    this.manager.on(WebSocketShardEvents.Ready, (_data, shardId) =>
      logger.info('shard ready', { shardId }),
    );
    this.manager.on(WebSocketShardEvents.Resumed, (shardId) =>
      logger.info('shard resumed', { shardId }),
    );
    this.manager.on(WebSocketShardEvents.Closed, (code, shardId) =>
      logger.warn('shard closed', { shardId, code }),
    );
    this.manager.on(WebSocketShardEvents.Error, (err, shardId) => {
      const refused = /disallowed intents/i.test(err.message);

      if (refused) {
        this.fatal = new Error(INTENTS_HINT, { cause: err });
      }

      logger.error(refused ? INTENTS_HINT : 'shard error', { shardId, err });
    });
  }

  /** Rejects with a real `Error` (never `undefined`) when a shard can't connect. */
  async connect(): Promise<void> {
    await this.manager.connect().catch((err: unknown) => {
      throw (
        this.fatal ??
        (err instanceof Error
          ? err
          : new Error('Gateway connection failed', { cause: err }))
      );
    });
  }

  async destroy(): Promise<void> {
    await this.manager.destroy();
  }
}

function resolveIntents(intents: GatewayOptions['intents']): number {
  if (typeof intents === 'number') {
    return intents;
  }

  if (intents?.length) {
    return intents.reduce((all, bit) => all | bit, 0);
  }

  return DEFAULT_INTENTS;
}
