import type { RawFile } from '@discordjs/rest';
import type { RequestMethod, RestRequest } from '../rest-client';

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
