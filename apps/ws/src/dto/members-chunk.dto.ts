import { GuildMemberDto } from './guild-member.dto';
import { PresenceUpdateDto } from './presence.dto';

export class GuildMembersChunkDto {
  guildId: string;
  members: GuildMemberDto[];
  chunkIndex: number;
  chunkCount: number;
  /** Requested user ids that were not found. */
  notFound: string[];
  /** Only when presences were requested. */
  presences: PresenceUpdateDto[];
  nonce: string | null;

  constructor(c: any) {
    this.guildId = c.guild_id;
    this.members = (c.members ?? []).map(
      (m: any) => new GuildMemberDto({ ...m, guild_id: c.guild_id }),
    );
    this.chunkIndex = c.chunk_index ?? 0;
    this.chunkCount = c.chunk_count ?? 1;
    this.notFound = (c.not_found ?? []).map(String);
    this.presences = (c.presences ?? []).map(
      (p: any) => new PresenceUpdateDto({ ...p, guild_id: c.guild_id }),
    );
    this.nonce = c.nonce ?? null;
  }
}
