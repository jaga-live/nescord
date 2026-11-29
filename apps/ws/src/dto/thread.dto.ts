import type {
  APIThreadChannel,
  APIThreadMember,
  GatewayThreadDeleteDispatchData,
  GatewayThreadListSyncDispatchData,
  GatewayThreadMembersUpdateDispatchData,
} from 'discord-api-types/v10';
import { toMember, type GuildMemberDto } from './guild-member.dto';
import { camelize, type CamelCased } from './util';

export type ThreadMemberDto = Omit<CamelCased<APIThreadMember>, 'member'> & {
  guildId: string;
  /** The thread id. */
  id?: string;
  /** Only sent when the members intent is on and the thread was not just synced. */
  member: GuildMemberDto | null;
};

export type ThreadMetadataDto = CamelCased<
  NonNullable<APIThreadChannel['thread_metadata']>
>;

export type ThreadDto = Omit<
  CamelCased<APIThreadChannel>,
  'guildId' | 'member'
> & {
  guildId: string;
  /** The bot's own membership, when it has joined. */
  member: ThreadMemberDto | null;
  /** True when this `threadCreate` is a brand new thread, not the bot being added to one. */
  newlyCreated?: boolean;
};

export type ThreadDeleteDto = CamelCased<GatewayThreadDeleteDispatchData>;

export type ThreadListSyncDto = Omit<
  CamelCased<GatewayThreadListSyncDispatchData>,
  'threads' | 'members'
> & {
  threads: ThreadDto[];
  /** The bot's memberships in those threads. */
  members: ThreadMemberDto[];
};

export type ThreadMembersUpdateDto = Omit<
  CamelCased<GatewayThreadMembersUpdateDispatchData>,
  'addedMembers'
> & { addedMembers?: ThreadMemberDto[] };

export function toThreadMember(
  threadMember: APIThreadMember,
  guildId: string,
  threadId = threadMember.id,
): ThreadMemberDto {
  return {
    ...camelize(threadMember),
    guildId,
    id: threadId,
    member: threadMember.member ? toMember(threadMember.member, guildId) : null,
  };
}

export function toThread(thread: object, guildId?: string): ThreadDto {
  const t = thread as APIThreadChannel;
  const guild = t.guild_id ?? guildId ?? '';

  return {
    ...(camelize(t) as unknown as ThreadDto),
    guildId: guild,
    member: t.member ? toThreadMember(t.member, guild, t.id) : null,
  };
}
