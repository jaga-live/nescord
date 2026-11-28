import type { EventBatch, GatewayPacket } from './events';
import { defaultLogger, type Logger } from './logger';

export interface ForwarderOptions {
  /**
   * Where workers receive events, e.g. `http://workers:3000/events`. Point it
   * at one worker, or at the load balancer or service in front of many.
   */
  url: string;
  /** Sent as `Authorization: Bearer <secret>`; the worker rejects batches without it. */
  secret?: string;
  /** Requests in flight at once. Default 8. */
  concurrency?: number;
  /** Max packets per request. Default 100. */
  batchSize?: number;
  /** Max packets waiting to be sent; the oldest are dropped beyond it. Default 20000. */
  maxQueue?: number;
  /** Retries after the first attempt fails. Default 4. */
  retries?: number;
  /** First retry delay in ms; doubles each retry up to `maxRetryDelay`. Default 200. */
  retryDelay?: number;
  /** Default 2000. */
  maxRetryDelay?: number;
  /** Per-request timeout in ms. Default 10000. */
  timeout?: number;
  logger?: Logger;
}

export interface ForwarderStats {
  sent: number;
  dropped: number;
  queued: number;
}

/**
 * Sends gateway packets to the workers over HTTP, in batches. A failed batch
 * is retried a few times and then dropped. Packets wait in memory only while
 * requests are in flight; that buffer is capped so a worker outage can't take
 * the gateway down with it.
 */
export class HttpForwarder {
  private readonly queue: GatewayPacket[] = [];
  private readonly senders = new Set<Promise<void>>();
  private readonly headers: Record<string, string>;
  private readonly logger: Logger;
  private sent = 0;
  private dropped = 0;

  constructor(private readonly options: ForwarderOptions) {
    if (!options.url) {
      throw new Error('HttpForwarder needs the worker URL');
    }

    this.headers = { 'content-type': 'application/json' };

    if (options.secret) {
      this.headers.authorization = `Bearer ${options.secret}`;
    }

    this.logger = options.logger ?? defaultLogger;
  }

  push(packet: GatewayPacket): void {
    this.queue.push(packet);

    if (this.queue.length > (this.options.maxQueue ?? 20_000)) {
      this.queue.shift();
      this.dropped++;
    }

    if (this.senders.size < (this.options.concurrency ?? 8)) {
      const sender: Promise<void> = this.send().finally(() =>
        this.senders.delete(sender),
      );

      this.senders.add(sender);
    }
  }

  stats(): ForwarderStats {
    return {
      sent: this.sent,
      dropped: this.dropped,
      queued: this.queue.length,
    };
  }

  /** Resolves once every queued packet was delivered or dropped. */
  async flush(): Promise<void> {
    while (this.senders.size) {
      await Promise.all(this.senders);
    }
  }

  private async send(): Promise<void> {
    // Yield once so packets pushed in the same tick go out in one batch.
    await new Promise((resolve) => setImmediate(resolve));

    while (this.queue.length) {
      const batch = this.queue.splice(0, this.options.batchSize ?? 100);

      if (await this.deliver(batch)) {
        this.sent += batch.length;
      } else {
        this.dropped += batch.length;
      }
    }
  }

  private async deliver(packets: GatewayPacket[]): Promise<boolean> {
    const { url } = this.options;
    const body = JSON.stringify({ packets } satisfies EventBatch);
    const retries = this.options.retries ?? 4;

    for (let attempt = 0; ; attempt++) {
      const status = await fetch(url, {
        method: 'POST',
        headers: this.headers,
        body,
        signal: AbortSignal.timeout(this.options.timeout ?? 10_000),
      }).then(
        (res) => {
          void res.body?.cancel();

          return res.status;
        },
        () => 0,
      );

      if (status >= 200 && status < 300) {
        return true;
      }

      const retryable = status === 0 || status === 429 || status >= 500;

      if (!retryable || attempt >= retries) {
        this.logger.warn('event batch dropped', {
          url,
          status,
          packets: packets.length,
          attempts: attempt + 1,
        });

        return false;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, this.backoff(attempt)),
      );
    }
  }

  private backoff(attempt: number): number {
    const base = Math.min(
      (this.options.retryDelay ?? 200) * 2 ** attempt,
      this.options.maxRetryDelay ?? 2_000,
    );

    return base / 2 + Math.random() * (base / 2);
  }
}
