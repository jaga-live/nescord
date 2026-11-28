import { timingSafeEqual } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Logger } from '@nescord/rest';
import type { EventBatch } from '@nescord/ws';
import type { Dispatcher } from './dispatcher';

export interface EventServerOptions {
  port?: number;
  host?: string;
  secret?: string;
  /** Default 5 MB. */
  maxBodyBytes?: number;
}

/**
 * Worker endpoint that receives batches from the gateway's `HttpForwarder`.
 * `POST /events` → 202 once the batch is accepted. `GET /health` reports how
 * many events are still being handled.
 */
export class EventServer {
  private readonly server: Server;

  constructor(
    private readonly options: EventServerOptions,
    private readonly dispatcher: Dispatcher,
    private readonly logger: Logger,
  ) {
    this.server = createServer((req, res) => {
      this.handle(req, res).catch((err: Error) => {
        this.logger.error('event server failed', { err });
        reply(res, 500);
      });
    });
  }

  listen(): Promise<AddressInfo> {
    return new Promise((resolve) => {
      this.server.listen(
        this.options.port ?? 3000,
        this.options.host ?? '0.0.0.0',
        () => {
          const address = this.server.address() as AddressInfo;

          this.logger.info('event server listening', { port: address.port });
          resolve(address);
        },
      );
    });
  }

  close(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  private async handle(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const path = new URL(req.url ?? '/', 'http://worker').pathname;

    if (req.method === 'GET' && path === '/health') {
      return reply(res, 200, { pending: this.dispatcher.size });
    }

    if (req.method !== 'POST' || path !== '/events') {
      req.resume();

      return reply(res, 404);
    }

    if (
      this.options.secret &&
      !sameSecret(req.headers.authorization, `Bearer ${this.options.secret}`)
    ) {
      req.resume();

      return reply(res, 401);
    }

    const body = await readBody(
      req,
      this.options.maxBodyBytes ?? 5 * 1024 * 1024,
    );

    if (body === undefined) {
      res.writeHead(413, { connection: 'close' }).end(() => req.destroy());

      return;
    }

    const batch = await Promise.resolve()
      .then(() => JSON.parse(body) as EventBatch)
      .catch(() => undefined);

    if (!batch || !Array.isArray(batch.packets)) {
      return reply(res, 400);
    }

    for (const packet of batch.packets) {
      this.dispatcher.push(packet);
    }
    reply(res, 202);
  }
}

function reply(res: ServerResponse, status: number, body?: unknown): void {
  if (res.headersSent) {
    return void res.end();
  }

  res.writeHead(
    status,
    body === undefined ? undefined : { 'content-type': 'application/json' },
  );
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

function sameSecret(given: string | undefined, expected: string): boolean {
  if (!given) {
    return false;
  }

  const a = Buffer.from(given);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}

/** Resolves `undefined` when the body exceeds `limit`. */
function readBody(
  req: IncomingMessage,
  limit: number,
): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    req.on('data', (chunk: Buffer) => {
      size += chunk.length;

      // Keep reading (and discarding) so the 413 can still reach the caller.
      if (size > limit) {
        chunks.length = 0;
        resolve(undefined);

        return;
      }

      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
