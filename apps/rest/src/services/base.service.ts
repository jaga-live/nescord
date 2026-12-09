import type { RawFile } from '@discordjs/rest';
import type { RequestMethod, RestRequest } from '../rest-client';

const SEGMENT = /^[\w@.~%-]+$/;
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;
const ENCODED_SEPARATOR = /%(?:2f|5c|3f|23)/i;

/**
 * Builds a route from a template. Every value must be a single path segment
 * (an id, a token, `@me`, a percent-encoded emoji). Anything else, such as
 * `../` in a message id typed into a command, would change which endpoint is
 * called, so it throws instead.
 * @example route`/channels/${channelId}/messages/${messageId}`
 */
export function route(
  parts: TemplateStringsArray,
  ...values: Array<string | number | bigint>
): string {
  return parts.reduce((path, part, i) => path + segment(values[i - 1]) + part);
}

function segment(value: unknown): string {
  const text =
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
      ? String(value)
      : '';

  if (
    !SEGMENT.test(text) ||
    DOT_SEGMENT.test(text) ||
    ENCODED_SEPARATOR.test(text)
  ) {
    throw new TypeError(
      `Not a valid id: ${JSON.stringify(String(value).slice(0, 64))}`,
    );
  }

  return text;
}

export interface RequestExtras {
  reason?: string;
  files?: RawFile[];
  query?: Record<string, string | number | boolean | undefined | null>;
}

export abstract class BaseService {
  constructor(protected readonly request: RestRequest) {}

  protected $get<T = unknown>(route: string, extras?: RequestExtras) {
    return this.call<T>('GET', route, undefined, extras);
  }

  protected $post<T = unknown>(
    route: string,
    body?: unknown,
    extras?: RequestExtras,
  ) {
    return this.call<T>('POST', route, body, extras);
  }

  protected $patch<T = unknown>(
    route: string,
    body?: unknown,
    extras?: RequestExtras,
  ) {
    return this.call<T>('PATCH', route, body, extras);
  }

  protected $put<T = unknown>(
    route: string,
    body?: unknown,
    extras?: RequestExtras,
  ) {
    return this.call<T>('PUT', route, body, extras);
  }

  protected $delete<T = unknown>(route: string, extras?: RequestExtras) {
    return this.call<T>('DELETE', route, undefined, extras);
  }

  private call<T>(
    method: RequestMethod,
    route: string,
    body: unknown,
    extras: RequestExtras = {},
  ) {
    return this.request<T>(method, route, { body, ...extras });
  }
}
