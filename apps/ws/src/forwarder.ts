import type { GatewayPacket } from './events';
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
  /**
   * Max body size of one request in bytes. Default 1 MB, well under the
   * worker's 5 MB limit; a single larger packet still goes alone.
   */
  maxBatchBytes?: number;
  /** Max packets waiting to be sent; the oldest are dropped beyond it. Default 20000. */
  maxQueue?: number;
  /** Max bytes waiting to be sent; the oldest are dropped beyond it. Default 128 MB. */
  maxQueueBytes?: number;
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
  /** Bytes of JSON waiting to be sent. */
  queuedBytes: number;
}

/** A packet already turned into JSON, so it is serialised once and its size is known. */
interface Encoded {
  json: string;
  bytes: number;
}

const PAYLOAD_TOO_LARGE = 413;

/**
 * Sends gateway packets to the workers over HTTP, in batches limited by count
 * and by bytes. A failed batch is retried a few times and then dropped; one
 * the worker refuses as too large is split in two and sent again. Packets
 * wait in memory only while requests are in flight; that buffer is capped by
 * count and by bytes so a worker outage can't take the gateway down with it.
 */
export class HttpForwarder {
  private queue: Encoded[] = [];
  /** Index of the oldest packet in `queue`; avoids shifting a large array. */
  private head = 0;
  private queuedBytes = 0;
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
    const json = JSON.stringify(packet);

    this.queue.push({ json, bytes: Buffer.byteLength(json) });
    this.queuedBytes += this.queue[this.queue.length - 1].bytes;

    const maxQueue = this.options.maxQueue ?? 20_000;
    const maxBytes = this.options.maxQueueBytes ?? 128 * 1024 * 1024;

    while (
      this.size > 1 &&
      (this.size > maxQueue || this.queuedBytes > maxBytes)
    ) {
      this.take();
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
      queued: this.size,
      queuedBytes: this.queuedBytes,
    };
  }

  /** Resolves once every queued packet was delivered or dropped. */
  async flush(): Promise<void> {
    while (this.senders.size) {
      await Promise.all(this.senders);
    }
  }

  private get size(): number {
    return this.queue.length - this.head;
  }

  /** Removes and returns the oldest packet. */
  private take(): Encoded {
    const packet = this.queue[this.head++];

    this.queuedBytes -= packet.bytes;

    // Compact once the consumed part is the larger half.
    if (this.head > 1024 && this.head * 2 > this.queue.length) {
      this.queue = this.queue.slice(this.head);
      this.head = 0;
    }

    return packet;
  }

  private nextBatch(): Encoded[] {
    const maxCount = this.options.batchSize ?? 100;
    const maxBytes = this.options.maxBatchBytes ?? 1024 * 1024;
    const batch: Encoded[] = [];
    let bytes = 0;

    while (
      this.size &&
      batch.length < maxCount &&
      (!batch.length || bytes + this.queue[this.head].bytes <= maxBytes)
    ) {
      const packet = this.take();

      batch.push(packet);
      bytes += packet.bytes;
    }

    return batch;
  }

  private async send(): Promise<void> {
    // Yield once so packets pushed in the same tick go out in one batch.
    await new Promise((resolve) => setImmediate(resolve));

    while (this.size) {
      await this.deliver(this.nextBatch());
    }
  }

  /** Sends a batch, halving it while the worker answers 413. */
  private async deliver(packets: Encoded[]): Promise<void> {
    const status = await this.post(packets);

    if (status === PAYLOAD_TOO_LARGE && packets.length > 1) {
      const half = Math.ceil(packets.length / 2);

      await this.deliver(packets.slice(0, half));
      await this.deliver(packets.slice(half));

      return;
    }

    if (status >= 200 && status < 300) {
      this.sent += packets.length;
    } else {
      this.dropped += packets.length;
    }
  }

  /** Posts with retries; resolves the final status (0 for a network error). */
  private async post(packets: Encoded[]): Promise<number> {
    const { url } = this.options;
    const body = `{"packets":[${packets.map((p) => p.json).join(',')}]}`;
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
        return status;
      }

      if (status === PAYLOAD_TOO_LARGE && packets.length > 1) {
        return status;
      }

      const retryable = status === 0 || status === 429 || status >= 500;

      if (!retryable || attempt >= retries) {
        this.logger.warn(
          status === PAYLOAD_TOO_LARGE
            ? 'event dropped: larger than the worker accepts'
            : 'event batch dropped',
          {
            url,
            status,
            packets: packets.length,
            bytes: Buffer.byteLength(body),
            attempts: attempt + 1,
          },
        );

        return status;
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
