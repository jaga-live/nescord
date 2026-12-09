import { timingSafeEqual } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DiscordAPIError,
  HTTPError,
  REST,
  type RESTOptions,
  type RouteLike,
} from '@discordjs/rest';
import { defaultLogger, type Logger } from './logger';

export interface RestProxyOptions {
  port?: number;
  host?: string;
  /** Token for every request. Omit to forward each caller's `Authorization` header. */
  token?: string;
  /**
   * Callers must send this in the `x-nescord-secret` header (`RestClient` does
   * when given `proxySecret`). Without it, anyone who can reach the port can
   * act as the bot, so only leave it out on a private network.
   */
  secret?: string;
  /** Largest request body accepted. Default 50 MB. */
  maxBodyBytes?: number;
  /** Extra `@discordjs/rest` options (e.g. `api` to point at a test server). */
  discord?: Partial<RESTOptions>;
  logger?: Logger;
}

const FORWARDED_HEADERS = [
  'content-type',
  'authorization',
  'x-audit-log-reason',
];
const SECRET_HEADER = 'x-nescord-secret';
const DROPPED_RESPONSE_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
]);

/**
 * HTTP proxy in front of Discord. All bot processes send REST calls here, so
 * one `@discordjs/rest` instance owns the rate-limit buckets for the token.
 */
export class RestProxy {
  readonly discord: REST;
  private readonly server: Server;
  private readonly logger: Logger;

  constructor(private readonly options: RestProxyOptions = {}) {
    this.logger = options.logger ?? defaultLogger;
    this.discord = new REST({ version: '10', ...options.discord });

    if (options.token) {
      this.discord.setToken(options.token);
    }

    this.server = createServer((req, res) => {
      this.handle(req, res).catch((err: Error) => {
        this.logger.error('rest proxy failed', { err });

        if (!res.headersSent) {
          res.writeHead(500);
        }

        res.end();
      });
    });
  }

  listen(): Promise<AddressInfo> {
    return new Promise((resolve) => {
      this.server.listen(
        this.options.port ?? 8080,
        this.options.host ?? '0.0.0.0',
        () => {
          const address = this.server.address() as AddressInfo;

          this.logger.info('rest proxy listening', { port: address.port });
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
    if (
      this.options.secret &&
      !sameSecret(req.headers[SECRET_HEADER], this.options.secret)
    ) {
      req.resume();
      res.writeHead(401).end();

      return;
    }

    const url = new URL(req.url ?? '/', 'http://proxy');
    const body = await readBody(
      req,
      this.options.maxBodyBytes ?? 50 * 1024 * 1024,
    );

    if (!body) {
      res.writeHead(413, { connection: 'close' }).end(() => req.destroy());

      return;
    }

    const headers: Record<string, string> = {};

    for (const name of FORWARDED_HEADERS) {
      const value = req.headers[name];

      if (typeof value === 'string') {
        headers[name] = value;
      }
    }

    if (this.options.token) {
      delete headers.authorization;
    }

    // A caller that gave up (timeout, shutdown) no longer waits in the queue,
    // so its request is not sent to Discord after it stopped listening.
    const abandoned = new AbortController();

    res.on('close', () => {
      if (!res.writableFinished) {
        abandoned.abort();
      }
    });

    const response = await this.discord
      .queueRequest({
        method: (req.method ?? 'GET') as never,
        fullRoute: url.pathname.replace(/^\/api(\/v\d+)?/, '') as RouteLike,
        body: body.length ? body : undefined,
        passThroughBody: true,
        query: url.searchParams,
        headers,
        auth: Boolean(this.options.token),
        signal: abandoned.signal,
      })
      .catch((err: unknown) => err);

    if (abandoned.signal.aborted) {
      return;
    }

    if (response instanceof DiscordAPIError || response instanceof HTTPError) {
      res.writeHead(response.status, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify(
          'rawError' in response
            ? response.rawError
            : { message: response.message },
        ),
      );

      return;
    }

    if (response instanceof Error) {
      this.logger.warn('rest proxy upstream error', {
        err: response,
        route: url.pathname,
      });
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: response.message }));

      return;
    }

    const upstream = response as Awaited<ReturnType<REST['queueRequest']>>;

    res.statusCode = upstream.status;
    upstream.headers.forEach((value, name) => {
      if (!DROPPED_RESPONSE_HEADERS.has(name)) {
        res.setHeader(name, value);
      }
    });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  }
}

function sameSecret(
  given: string | string[] | undefined,
  expected: string,
): boolean {
  if (typeof given !== 'string') {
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
): Promise<Buffer | undefined> {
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
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
