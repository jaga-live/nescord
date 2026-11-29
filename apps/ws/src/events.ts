import type {
  APIChannel,
  APIEntitlement,
  APIGuild,
  APIGuildMember,
  APIUser,
  APIVoiceState,
  APIAutoModerationRule,
  APIGuildScheduledEvent,
  APIInteraction,
  APIMessage,
  GatewayAutoModerationActionExecutionDispatchData,
  GatewayChannelPinsUpdateDispatchData,
  GatewayGuildAuditLogEntryCreateDispatchData,
  GatewayGuildBanModifyDispatchData,
  GatewayGuildCreateDispatchData,
  GatewayGuildDeleteDispatchData,
  GatewayGuildEmojisUpdateDispatchData,
  GatewayGuildMemberAddDispatchData,
  GatewayGuildMemberRemoveDispatchData,
  GatewayGuildMemberUpdateDispatchData,
  GatewayGuildMembersChunkDispatchData,
  GatewayGuildRoleDeleteDispatchData,
  GatewayGuildRoleModifyDispatchData,
  GatewayGuildScheduledEventUserAddDispatchData,
  GatewayGuildStickersUpdateDispatchData,
  GatewayInviteCreateDispatchData,
  GatewayInviteDeleteDispatchData,
  GatewayMessageDeleteBulkDispatchData,
  GatewayMessageDeleteDispatchData,
  GatewayMessagePollVoteDispatchData,
  GatewayMessageReactionAddDispatchData,
  GatewayMessageReactionRemoveAllDispatchData,
  GatewayMessageReactionRemoveEmojiDispatchData,
  GatewayPresenceUpdateDispatchData,
  GatewayReadyDispatchData,
  GatewayThreadDeleteDispatchData,
  GatewayThreadListSyncDispatchData,
  GatewayThreadMemberUpdateDispatchData,
  GatewayThreadMembersUpdateDispatchData,
  GatewayTypingStartDispatchData,
  GatewayVoiceServerUpdateDispatchData,
  GatewayWebhooksUpdateDispatchData,
} from 'discord-api-types/v10';
import { EventType } from './enum/event-type.enum';
import {
  camelize,
  toAuditLogEntry,
  toBan,
  toChannel,
  toGuildCreate,
  toGuildUpdate,
  toInteraction,
  toMember,
  toMembersChunk,
  toMessage,
  toPresence,
  toReaction,
  toReady,
  toRole,
  toThread,
  toThreadMember,
  toTypingStart,
  toUser,
  toVoiceState,
  type AutoModerationActionExecutionDto,
  type AutoModerationRuleDto,
  type ChannelPinsUpdateDto,
  type EntitlementDto,
  type GuildAuditLogEntryDto,
  type GuildBanDto,
  type GuildChannelDto,
  type GuildCreateDto,
  type GuildDeleteDto,
  type GuildEmojisUpdateDto,
  type GuildMemberDto,
  type GuildMemberRemoveDto,
  type GuildMembersChunkDto,
  type GuildMessageDto,
  type GuildRoleDeleteDto,
  type GuildRoleDto,
  type GuildScheduledEventDto,
  type GuildScheduledEventUserDto,
  type GuildStickersUpdateDto,
  type GuildUpdateDto,
  type InteractionDto,
  type InviteCreateDto,
  type InviteDeleteDto,
  type MessageDeleteBulkDto,
  type MessageDeleteDto,
  type MessagePollVoteDto,
  type MessageReactionDto,
  type MessageReactionRemoveAllDto,
  type MessageReactionRemoveEmojiDto,
  type PresenceUpdateDto,
  type RawEventDto,
  type ReadyDto,
  type ThreadDeleteDto,
  type ThreadDto,
  type ThreadListSyncDto,
  type ThreadMemberDto,
  type ThreadMembersUpdateDto,
  type TypingStartDto,
  type UserDto,
  type VoiceServerUpdateDto,
  type VoiceStateDto,
  type WebhooksUpdateDto,
} from './dto';

/** A gateway dispatch as it travels from the gateway to the bot: Discord's `t` and `d`, plus the shard id and count. */
export interface GatewayPacket {
  t: string;
  /** Shard id. */
  s: number;
  /** Total shards, known once that shard is ready. */
  n?: number;
  d: unknown;
}

/** Second argument of every event handler. */
export interface EventMeta {
  /** The shard this event came from. */
  shardId: number;
  /** How many shards the bot runs in total. */
  shardCount: number;
}

export interface EventBatch {
  packets: GatewayPacket[];
}

export interface EventMap {
  messageCreate: GuildMessageDto;
  messageUpdate: GuildMessageDto;
  messageDelete: MessageDeleteDto;
  messageDeleteBulk: MessageDeleteBulkDto;
  messagePollVoteAdd: MessagePollVoteDto;
  messagePollVoteRemove: MessagePollVoteDto;
  messageReactionAdd: MessageReactionDto;
  messageReactionRemove: MessageReactionDto;
  messageReactionRemoveAll: MessageReactionRemoveAllDto;
  messageReactionRemoveEmoji: MessageReactionRemoveEmojiDto;
  guildMemberAdd: GuildMemberDto;
  guildMemberUpdate: GuildMemberDto;
  guildMemberRemove: GuildMemberRemoveDto;
  guildMembersChunk: GuildMembersChunkDto;
  channelCreate: GuildChannelDto;
  channelUpdate: GuildChannelDto;
  channelDelete: GuildChannelDto;
  channelPinsUpdate: ChannelPinsUpdateDto;
  guildCreate: GuildCreateDto;
  guildUpdate: GuildUpdateDto;
  guildDelete: GuildDeleteDto;
  guildEmojisUpdate: GuildEmojisUpdateDto;
  guildStickersUpdate: GuildStickersUpdateDto;
  roleCreate: GuildRoleDto;
  roleUpdate: GuildRoleDto;
  roleDelete: GuildRoleDeleteDto;
  voiceStateUpdate: VoiceStateDto;
  voiceServerUpdate: VoiceServerUpdateDto;
  guildBanAdd: GuildBanDto;
  guildBanRemove: GuildBanDto;
  guildAuditLogEntryCreate: GuildAuditLogEntryDto;
  inviteCreate: InviteCreateDto;
  inviteDelete: InviteDeleteDto;
  presenceUpdate: PresenceUpdateDto;
  typingStart: TypingStartDto;
  threadCreate: ThreadDto;
  threadUpdate: ThreadDto;
  threadDelete: ThreadDeleteDto;
  threadListSync: ThreadListSyncDto;
  threadMembersUpdate: ThreadMembersUpdateDto;
  threadMemberUpdate: ThreadMemberDto;
  webhooksUpdate: WebhooksUpdateDto;
  guildScheduledEventCreate: GuildScheduledEventDto;
  guildScheduledEventUpdate: GuildScheduledEventDto;
  guildScheduledEventDelete: GuildScheduledEventDto;
  guildScheduledEventUserAdd: GuildScheduledEventUserDto;
  guildScheduledEventUserRemove: GuildScheduledEventUserDto;
  autoModerationRuleCreate: AutoModerationRuleDto;
  autoModerationRuleUpdate: AutoModerationRuleDto;
  autoModerationRuleDelete: AutoModerationRuleDto;
  autoModerationActionExecution: AutoModerationActionExecutionDto;
  entitlementCreate: EntitlementDto;
  entitlementUpdate: EntitlementDto;
  entitlementDelete: EntitlementDto;
  interactionCreate: InteractionDto;
  ready: ReadyDto;
  resumed: { shardId: number };
  userUpdate: UserDto;
  raw: RawEventDto;
}

export type EventName = keyof EventMap;

type Mapper = (d: any, shardId: number) => unknown;
type Entry = [EventType, Mapper];

/** Ties a mapper's result to what `EventMap` promises for that event. */
const on = <E extends EventType>(
  event: E,
  map: (d: any, shardId: number) => EventMap[`${E}`],
): Entry => [event, map];
/** Discord's payload unchanged but for camelCase keys. */
const plain = <T>(d: T) => camelize(d);
/** Same, with `guildId: null` in DMs. */
const dmCapable = <T extends { guild_id?: string }>(d: T) => ({
  ...camelize(d),
  guildId: d.guild_id ?? null,
});
const message = (d: APIMessage) => toMessage(d);
const member = (
  d: GatewayGuildMemberAddDispatchData | GatewayGuildMemberUpdateDispatchData,
) => toMember(d as APIGuildMember, d.guild_id);
const channel = (d: APIChannel) => toChannel(d);
const role = (d: GatewayGuildRoleModifyDispatchData) =>
  toRole(d.role, d.guild_id);
const ban = (d: GatewayGuildBanModifyDispatchData) => toBan(d, d.guild_id);
const thread = (d: APIChannel) => toThread(d);
const scheduledEvent = (d: APIGuildScheduledEvent) => plain(d);
const scheduledEventUser = (d: GatewayGuildScheduledEventUserAddDispatchData) =>
  plain(d);
const autoModRule = (d: APIAutoModerationRule) => plain(d);
const entitlement = (d: APIEntitlement) => dmCapable(d);
const pollVote = (d: GatewayMessagePollVoteDispatchData) => dmCapable(d);
const DISPATCH: Record<string, Entry> = {
  READY: on(EventType.Ready, (d: GatewayReadyDispatchData, shardId) =>
    toReady(d, shardId),
  ),
  RESUMED: on(EventType.Resumed, (_d, shardId) => ({ shardId })),
  USER_UPDATE: on(EventType.UserUpdate, (d: APIUser) => toUser(d)),

  MESSAGE_CREATE: on(EventType.MessageCreate, message),
  MESSAGE_UPDATE: on(EventType.MessageUpdate, message),
  MESSAGE_DELETE: on(
    EventType.MessageDelete,
    (d: GatewayMessageDeleteDispatchData) => dmCapable(d),
  ),
  MESSAGE_DELETE_BULK: on(
    EventType.MessageDeleteBulk,
    (d: GatewayMessageDeleteBulkDispatchData) => dmCapable(d),
  ),
  MESSAGE_POLL_VOTE_ADD: on(EventType.MessagePollVoteAdd, pollVote),
  MESSAGE_POLL_VOTE_REMOVE: on(EventType.MessagePollVoteRemove, pollVote),
  MESSAGE_REACTION_ADD: on(
    EventType.MessageReactionAdd,
    (d: GatewayMessageReactionAddDispatchData) => toReaction(d),
  ),
  MESSAGE_REACTION_REMOVE: on(
    EventType.MessageReactionRemove,
    (d: GatewayMessageReactionAddDispatchData) => toReaction(d),
  ),
  MESSAGE_REACTION_REMOVE_ALL: on(
    EventType.MessageReactionRemoveAll,
    (d: GatewayMessageReactionRemoveAllDispatchData) => dmCapable(d),
  ),
  MESSAGE_REACTION_REMOVE_EMOJI: on(
    EventType.MessageReactionRemoveEmoji,
    (d: GatewayMessageReactionRemoveEmojiDispatchData) => dmCapable(d),
  ),

  GUILD_MEMBER_ADD: on(EventType.GuildMemberAdd, member),
  GUILD_MEMBER_UPDATE: on(EventType.GuildMemberUpdate, member),
  GUILD_MEMBER_REMOVE: on(
    EventType.GuildMemberRemove,
    (d: GatewayGuildMemberRemoveDispatchData) => plain(d),
  ),
  GUILD_MEMBERS_CHUNK: on(
    EventType.GuildMembersChunk,
    (d: GatewayGuildMembersChunkDispatchData) => toMembersChunk(d),
  ),

  CHANNEL_CREATE: on(EventType.ChannelCreate, channel),
  CHANNEL_UPDATE: on(EventType.ChannelUpdate, channel),
  CHANNEL_DELETE: on(EventType.ChannelDelete, channel),
  CHANNEL_PINS_UPDATE: on(
    EventType.ChannelPinsUpdate,
    (d: GatewayChannelPinsUpdateDispatchData) => dmCapable(d),
  ),

  GUILD_CREATE: on(EventType.GuildCreate, (d: GatewayGuildCreateDispatchData) =>
    toGuildCreate(d),
  ),
  GUILD_UPDATE: on(EventType.GuildUpdate, (d: APIGuild) => toGuildUpdate(d)),
  GUILD_DELETE: on(EventType.GuildDelete, (d: GatewayGuildDeleteDispatchData) =>
    plain(d),
  ),
  GUILD_EMOJIS_UPDATE: on(
    EventType.GuildEmojisUpdate,
    (d: GatewayGuildEmojisUpdateDispatchData) => plain(d),
  ),
  GUILD_STICKERS_UPDATE: on(
    EventType.GuildStickersUpdate,
    (d: GatewayGuildStickersUpdateDispatchData) => plain(d),
  ),

  GUILD_ROLE_CREATE: on(EventType.RoleCreate, role),
  GUILD_ROLE_UPDATE: on(EventType.RoleUpdate, role),
  GUILD_ROLE_DELETE: on(
    EventType.RoleDelete,
    (d: GatewayGuildRoleDeleteDispatchData) => plain(d),
  ),

  VOICE_STATE_UPDATE: on(EventType.VoiceStateUpdate, (d: APIVoiceState) =>
    toVoiceState(d),
  ),
  VOICE_SERVER_UPDATE: on(
    EventType.VoiceServerUpdate,
    (d: GatewayVoiceServerUpdateDispatchData) => plain(d),
  ),

  GUILD_BAN_ADD: on(EventType.GuildBanAdd, ban),
  GUILD_BAN_REMOVE: on(EventType.GuildBanRemove, ban),
  GUILD_AUDIT_LOG_ENTRY_CREATE: on(
    EventType.GuildAuditLogEntryCreate,
    (d: GatewayGuildAuditLogEntryCreateDispatchData) =>
      toAuditLogEntry(d, d.guild_id),
  ),

  INVITE_CREATE: on(
    EventType.InviteCreate,
    (d: GatewayInviteCreateDispatchData) => dmCapable(d),
  ),
  INVITE_DELETE: on(
    EventType.InviteDelete,
    (d: GatewayInviteDeleteDispatchData) => dmCapable(d),
  ),

  PRESENCE_UPDATE: on(
    EventType.PresenceUpdate,
    (d: GatewayPresenceUpdateDispatchData) => toPresence(d),
  ),
  TYPING_START: on(EventType.TypingStart, (d: GatewayTypingStartDispatchData) =>
    toTypingStart(d),
  ),

  THREAD_CREATE: on(EventType.ThreadCreate, thread),
  THREAD_UPDATE: on(EventType.ThreadUpdate, thread),
  THREAD_DELETE: on(
    EventType.ThreadDelete,
    (d: GatewayThreadDeleteDispatchData) => plain(d),
  ),
  THREAD_LIST_SYNC: on(
    EventType.ThreadListSync,
    (d: GatewayThreadListSyncDispatchData) => ({
      ...plain(d),
      threads: (d.threads ?? []).map((t) => toThread(t, d.guild_id)),
      members: (d.members ?? []).map((m) => toThreadMember(m, d.guild_id)),
    }),
  ),
  THREAD_MEMBERS_UPDATE: on(
    EventType.ThreadMembersUpdate,
    (d: GatewayThreadMembersUpdateDispatchData) => {
      const { added_members: added, ...rest } = d;

      return {
        ...plain(rest),
        ...(added && {
          addedMembers: added.map((m) => toThreadMember(m, d.guild_id)),
        }),
      };
    },
  ),
  THREAD_MEMBER_UPDATE: on(
    EventType.ThreadMemberUpdate,
    (d: GatewayThreadMemberUpdateDispatchData) => toThreadMember(d, d.guild_id),
  ),

  WEBHOOKS_UPDATE: on(
    EventType.WebhooksUpdate,
    (d: GatewayWebhooksUpdateDispatchData) => plain(d),
  ),

  GUILD_SCHEDULED_EVENT_CREATE: on(
    EventType.GuildScheduledEventCreate,
    scheduledEvent,
  ),
  GUILD_SCHEDULED_EVENT_UPDATE: on(
    EventType.GuildScheduledEventUpdate,
    scheduledEvent,
  ),
  GUILD_SCHEDULED_EVENT_DELETE: on(
    EventType.GuildScheduledEventDelete,
    scheduledEvent,
  ),
  GUILD_SCHEDULED_EVENT_USER_ADD: on(
    EventType.GuildScheduledEventUserAdd,
    scheduledEventUser,
  ),
  GUILD_SCHEDULED_EVENT_USER_REMOVE: on(
    EventType.GuildScheduledEventUserRemove,
    scheduledEventUser,
  ),

  AUTO_MODERATION_RULE_CREATE: on(
    EventType.AutoModerationRuleCreate,
    autoModRule,
  ),
  AUTO_MODERATION_RULE_UPDATE: on(
    EventType.AutoModerationRuleUpdate,
    autoModRule,
  ),
  AUTO_MODERATION_RULE_DELETE: on(
    EventType.AutoModerationRuleDelete,
    autoModRule,
  ),
  AUTO_MODERATION_ACTION_EXECUTION: on(
    EventType.AutoModerationActionExecution,
    (d: GatewayAutoModerationActionExecutionDispatchData) => plain(d),
  ),

  ENTITLEMENT_CREATE: on(EventType.EntitlementCreate, entitlement),
  ENTITLEMENT_UPDATE: on(EventType.EntitlementUpdate, entitlement),
  ENTITLEMENT_DELETE: on(EventType.EntitlementDelete, entitlement),

  INTERACTION_CREATE: on(EventType.InteractionCreate, (d: APIInteraction) =>
    toInteraction(d),
  ),
};

/** Converts a packet to its typed event, or `undefined` for dispatches without a mapping. */
export function toEvent(
  packet: GatewayPacket,
): { type: EventType; data: unknown } | undefined {
  const entry = DISPATCH[packet.t];

  return entry && { type: entry[0], data: entry[1](packet.d, packet.s) };
}

/** Dispatch names (`MESSAGE_CREATE`, ...) that produce the given events. */
export function dispatchNamesFor(events: EventType[]): Set<string> {
  const wanted = new Set(events);

  return new Set(
    Object.keys(DISPATCH).filter((t) => wanted.has(DISPATCH[t][0])),
  );
}
