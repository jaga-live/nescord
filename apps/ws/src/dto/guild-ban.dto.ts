import type {
  APIBan,
  GatewayGuildBanModifyDispatchData,
} from 'discord-api-types/v10';
import { toUser, type UserDto } from './guild-member.dto';

/** A ban. Cached by `bot.bans` when that cache is on. */
export interface GuildBanDto {
  guildId: string;
  user: UserDto;
  /** Only REST reads carry it; `guildBanAdd` events do not. */
  reason: APIBan['reason'];
}

export function toBan(
  ban: APIBan | GatewayGuildBanModifyDispatchData,
  guildId: string,
): GuildBanDto {
  return {
    guildId,
    user: toUser(ban.user),
    reason: 'reason' in ban ? ban.reason : null,
  };
}
