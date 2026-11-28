import { UserDto } from './guild-member.dto';

export class GuildBanDto {
  guildId: string;
  user: UserDto;

  constructor(b: any) {
    this.guildId = b.guild_id ?? b.guildId;
    this.user = new UserDto(b.user);
  }
}
