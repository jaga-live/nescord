import { UserDto } from './guild-member.dto';

/** A ban. Cached by `bot.bans` when that cache is on. */
export class GuildBanDto {
  guildId: string;
  user: UserDto;
  /** Only REST reads carry it; `guildBanAdd` events do not. */
  reason: string | null;

  constructor(b: any) {
    this.guildId = b.guild_id ?? b.guildId;
    this.user = new UserDto(b.user);
    this.reason = b.reason ?? null;
  }
}
