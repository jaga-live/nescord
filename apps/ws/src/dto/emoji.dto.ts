import type { APIEmoji, APISticker } from 'discord-api-types/v10';
import type { CamelCased } from './util';

export type EmojiDto = CamelCased<APIEmoji>;

export type StickerDto = CamelCased<APISticker>;

export interface GuildEmojisUpdateDto {
  guildId: string;
  emojis: EmojiDto[];
}

export interface GuildStickersUpdateDto {
  guildId: string;
  stickers: StickerDto[];
}
