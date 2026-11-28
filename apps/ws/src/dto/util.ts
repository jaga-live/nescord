import type { MessageAttachmentDto } from './guild-message.dto';

/** Recursively converts snake_case keys to camelCase, for nested payloads that have no DTO of their own. */
export function camelize(value: unknown): any {
  if (Array.isArray(value)) {
    return value.map(camelize);
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
      camelize(v),
    ]),
  );
}

export function toAttachment(a: any): MessageAttachmentDto {
  return {
    id: a.id,
    filename: a.filename ?? a.name,
    size: a.size ?? 0,
    url: a.url,
    proxyUrl: a.proxy_url ?? a.proxyURL,
    height: a.height ?? null,
    width: a.width ?? null,
    contentType: a.content_type ?? null,
    description: a.description ?? null,
  };
}
