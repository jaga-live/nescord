import { GuildMemberDto } from './guild-member.dto';

export class TypingStartDto {
  guildId: string | null;
  channelId: string;
  userId: string;
  member: GuildMemberDto | null;
  timestamp: number;

  constructor(t: any) {
    this.guildId = t.guild_id ?? null;
    this.channelId = t.channel_id;
    this.userId = t.user_id;
    this.member = t.member
      ? new GuildMemberDto({ ...t.member, guild_id: t.guild_id })
      : null;
    this.timestamp = t.timestamp ?? Math.floor(Date.now() / 1000);
  }
}
