import { GuildMemberDto } from './guild-member.dto';

export class ThreadMemberDto {
  threadId: string;
  userId: string;
  guildId: string;
  joinTimestamp: string;
  flags: number;
  /** Only sent when the members intent is on and the thread was not just synced. */
  member: GuildMemberDto | null;

  constructor(m: any, guildId?: string) {
    this.threadId = m.id;
    this.userId = m.user_id;
    this.guildId = m.guild_id ?? guildId ?? '';
    this.joinTimestamp = m.join_timestamp;
    this.flags = m.flags ?? 0;
    this.member = m.member
      ? new GuildMemberDto({ ...m.member, guild_id: this.guildId })
      : null;
  }
}

export interface ThreadMetadataDto {
  archived: boolean;
  locked: boolean;
  /** Minutes of inactivity before it archives: 60, 1440, 4320 or 10080. */
  autoArchiveDuration: number;
  archiveTimestamp: string | null;
  /** Private threads only: whether non-moderators can add others. */
  invitable: boolean | null;
  createTimestamp: string | null;
}

export class ThreadDto {
  id: string;
  guildId: string;
  parentId: string | null;
  ownerId: string | null;
  name: string;
  /** 10 announcement, 11 public, 12 private. */
  type: number;
  lastMessageId: string | null;
  messageCount: number;
  memberCount: number;
  rateLimitPerUser: number;
  flags: number;
  /** Forum tag ids. */
  appliedTags: string[];
  metadata: ThreadMetadataDto;
  /** True when this `threadCreate` is the bot being added to an existing thread. */
  newlyCreated: boolean;
  /** The bot's own membership, when it has joined. */
  member: ThreadMemberDto | null;

  constructor(t: any) {
    const meta = t.thread_metadata ?? {};

    this.id = t.id;
    this.guildId = t.guild_id ?? '';
    this.parentId = t.parent_id ?? null;
    this.ownerId = t.owner_id ?? null;
    this.name = t.name;
    this.type = t.type;
    this.lastMessageId = t.last_message_id ?? null;
    this.messageCount = t.message_count ?? 0;
    this.memberCount = t.member_count ?? 0;
    this.rateLimitPerUser = t.rate_limit_per_user ?? 0;
    this.flags = t.flags ?? 0;
    this.appliedTags = t.applied_tags ?? [];
    this.metadata = {
      archived: !!meta.archived,
      locked: !!meta.locked,
      autoArchiveDuration: meta.auto_archive_duration ?? 0,
      archiveTimestamp: meta.archive_timestamp ?? null,
      invitable: meta.invitable ?? null,
      createTimestamp: meta.create_timestamp ?? null,
    };
    this.newlyCreated = !!t.newly_created;
    this.member = t.member
      ? new ThreadMemberDto({ id: t.id, ...t.member }, this.guildId)
      : null;
  }
}

export interface ThreadDeleteDto {
  id: string;
  guildId: string;
  parentId: string | null;
  type: number;
}

export interface ThreadListSyncDto {
  guildId: string;
  /** Parent channels being synced; `null` means the whole guild. */
  channelIds: string[] | null;
  threads: ThreadDto[];
  /** The bot's memberships in those threads. */
  members: ThreadMemberDto[];
}

export interface ThreadMembersUpdateDto {
  threadId: string;
  guildId: string;
  memberCount: number;
  added: ThreadMemberDto[];
  removedUserIds: string[];
}
