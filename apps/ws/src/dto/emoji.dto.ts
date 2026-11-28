export class EmojiDto {
  id: string | null;
  name: string | null;
  animated: boolean;
  available: boolean;
  managed: boolean;
  /** Roles allowed to use it; empty means everyone. */
  roles: string[];

  constructor(e: any) {
    this.id = e.id ?? null;
    this.name = e.name ?? null;
    this.animated = !!e.animated;
    this.available = e.available ?? true;
    this.managed = !!e.managed;
    this.roles = e.roles ?? [];
  }
}

export class StickerDto {
  id: string;
  name: string;
  description: string | null;
  /** Autocomplete tags, comma separated. */
  tags: string;
  formatType: number;
  available: boolean;

  constructor(s: any) {
    this.id = s.id;
    this.name = s.name;
    this.description = s.description ?? null;
    this.tags = s.tags ?? '';
    this.formatType = s.format_type;
    this.available = s.available ?? true;
  }
}

export interface GuildEmojisUpdateDto {
  guildId: string;
  emojis: EmojiDto[];
}

export interface GuildStickersUpdateDto {
  guildId: string;
  stickers: StickerDto[];
}
