import type {
  GatewayActivity,
  GatewayGuildMembersChunkPresence,
  GatewayPresenceClientStatus,
} from 'discord-api-types/v10';
import { camelize, type CamelCased } from './util';

export type PresenceActivityDto = CamelCased<GatewayActivity>;
export type ClientStatusDto = CamelCased<GatewayPresenceClientStatus>;

/** `user` is partial: often only its `id`. */
export type PresenceUpdateDto = CamelCased<GatewayGuildMembersChunkPresence> & {
  guildId: string;
  /** Same as `user.id`. */
  userId: string;
};

/** `guildId` is needed for presences nested in a guild payload, which carry none. */
export function toPresence(
  presence: GatewayGuildMembersChunkPresence & { guild_id?: string },
  guildId = presence.guild_id ?? '',
): PresenceUpdateDto {
  return { ...camelize(presence), guildId, userId: presence.user?.id ?? '' };
}
