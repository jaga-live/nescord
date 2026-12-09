import type { Logger } from '@nescord/rest';
import {
  toEvent,
  type EventMap,
  type EventMeta,
  type EventName,
  type EventType,
  type GatewayPacket,
} from '@nescord/ws';

/** An event handler. `meta` says which shard the event came from. */
export type Handler<E extends EventName> = (
  data: EventMap[E],
  meta: EventMeta,
) => unknown;
type SyncCache = (type: EventType, data: unknown) => unknown;

/**
 * Runs handlers for each packet as it arrives. A packet's cache update happens
 * before its handlers run. Nothing waits for an earlier packet: async handlers
 * for different packets overlap, as they do with an EventEmitter.
 */
export class Dispatcher {
  private readonly handlers = new Map<string, Set<Handler<never>>>();
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly syncCache: SyncCache,
    private readonly logger: Logger,
  ) {}

  on<E extends EventName>(event: E, handler: Handler<E>): void {
    let set = this.handlers.get(event);

    if (!set) {
      this.handlers.set(event, (set = new Set()));
    }

    set.add(handler as Handler<never>);
  }

  off<E extends EventName>(event: E, handler: Handler<E>): void {
    this.handlers.get(event)?.delete(handler as Handler<never>);
  }

  /** Packets whose handlers have not finished yet. */
  get size(): number {
    return this.running.size;
  }

  push(packet: GatewayPacket): void {
    const run: Promise<void> = this.handle(packet)
      .catch((err) =>
        this.logger.error('event dispatch failed', { t: packet.t, err }),
      )
      .finally(() => this.running.delete(run));

    this.running.add(run);
  }

  /** Resolves once every packet pushed so far has been handled. */
  async idle(): Promise<void> {
    while (this.running.size) {
      await Promise.all(this.running);
    }
  }

  private async handle(packet: GatewayPacket): Promise<void> {
    const meta: EventMeta = { shardId: packet.s, shardCount: packet.n ?? 1 };
    // A payload the mapper cannot read still reaches `raw` handlers.
    const event = await Promise.resolve()
      .then(() => toEvent(packet))
      .catch((err) => {
        this.logger.error('event mapping failed', { t: packet.t, err });

        return null;
      });

    if (event) {
      await Promise.resolve()
        .then(() => this.syncCache(event.type, event.data))
        .catch((err) =>
          this.logger.warn('cache sync failed', { event: event.type, err }),
        );
      await this.emit(event.type, event.data, meta);
    }

    if (this.handlers.get('raw')?.size) {
      await this.emit(
        'raw',
        { type: packet.t, data: packet.d, shardId: packet.s },
        meta,
      );
    }
  }

  private async emit(
    event: string,
    data: unknown,
    meta: EventMeta,
  ): Promise<void> {
    const handlers = this.handlers.get(event);

    if (!handlers) {
      return;
    }

    await Promise.all(
      [...handlers].map((handler) =>
        Promise.resolve()
          .then(() =>
            (handler as (data: unknown, meta: EventMeta) => unknown)(
              data,
              meta,
            ),
          )
          .catch((err) =>
            this.logger.error('event handler failed', { event, err }),
          ),
      ),
    );
  }
}
