import type {
  APIChannel,
  APIDMChannel,
  APIGroupDMChannel,
  APIOverwrite,
} from 'discord-api-types/v10';
import { camelize, type CamelCased, type Flat } from './util';

export type PermissionOverwriteDto = CamelCased<APIOverwrite>;

type Channel = Flat<
  CamelCased<Exclude<APIChannel, APIDMChannel | APIGroupDMChannel>>
>;

/**
 * A channel or thread. Fields that only some channel types have are optional.
 * Channels resolved from a slash command option carry only `id`, `name`,
 * `type`, `permissions` and, for threads, `parentId` and `threadMetadata`.
 */
export type GuildChannelDto = Omit<Channel, 'guildId'> & {
  /** `null` for a DM channel read over REST. */
  guildId: string | null;
  /** Resolved slash command options only: the invoking member's permissions there. */
  permissions?: string;
};

export function toChannel(
  channel: object,
  guildId?: string | null,
): GuildChannelDto {
  const mapped = camelize(channel) as GuildChannelDto;

  return { ...mapped, guildId: mapped.guildId ?? guildId ?? null };
}
