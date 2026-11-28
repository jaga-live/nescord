import { UserDto } from './guild-member.dto';

export class InviteCreateDto {
  guildId: string | null;
  channelId: string;
  code: string;
  inviter: UserDto | null;
  uses: number;
  maxUses: number;
  maxAge: number;
  temporary: boolean;
  createdAt: string;
  expiresAt: string | null;

  constructor(i: any) {
    this.guildId = i.guild_id ?? null;
    this.channelId = i.channel_id;
    this.code = i.code;
    this.inviter = i.inviter ? new UserDto(i.inviter) : null;
    this.uses = i.uses ?? 0;
    this.maxUses = i.max_uses ?? 0;
    this.maxAge = i.max_age ?? 0;
    this.temporary = !!i.temporary;
    this.createdAt = i.created_at ?? new Date().toISOString();
    this.expiresAt = i.expires_at ?? null;
  }
}

export interface InviteDeleteDto {
  guildId: string | null;
  channelId: string;
  code: string;
}
