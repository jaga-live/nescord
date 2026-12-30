export enum EventType {
  // Messages
  MessageCreate = 'messageCreate',
  MessageUpdate = 'messageUpdate',
  MessageDelete = 'messageDelete',
  MessageDeleteBulk = 'messageDeleteBulk',
  /** Needs the GuildMessagePolls (1 << 24) or DirectMessagePolls intent. */
  MessagePollVoteAdd = 'messagePollVoteAdd',
  MessagePollVoteRemove = 'messagePollVoteRemove',

  // Reactions
  MessageReactionAdd = 'messageReactionAdd',
  MessageReactionRemove = 'messageReactionRemove',
  MessageReactionRemoveAll = 'messageReactionRemoveAll',
  MessageReactionRemoveEmoji = 'messageReactionRemoveEmoji',

  // Members
  GuildMemberAdd = 'guildMemberAdd',
  GuildMemberUpdate = 'guildMemberUpdate',
  GuildMemberRemove = 'guildMemberRemove',
  GuildMembersChunk = 'guildMembersChunk',

  // Channels
  ChannelCreate = 'channelCreate',
  ChannelUpdate = 'channelUpdate',
  ChannelDelete = 'channelDelete',
  ChannelPinsUpdate = 'channelPinsUpdate',

  // Guilds
  GuildCreate = 'guildCreate',
  GuildUpdate = 'guildUpdate',
  GuildDelete = 'guildDelete',
  GuildEmojisUpdate = 'guildEmojisUpdate',
  GuildStickersUpdate = 'guildStickersUpdate',

  // Roles
  RoleCreate = 'roleCreate',
  RoleUpdate = 'roleUpdate',
  RoleDelete = 'roleDelete',

  // Voice
  VoiceStateUpdate = 'voiceStateUpdate',
  VoiceServerUpdate = 'voiceServerUpdate',

  // Bans
  GuildBanAdd = 'guildBanAdd',
  GuildBanRemove = 'guildBanRemove',

  // Audit log
  GuildAuditLogEntryCreate = 'guildAuditLogEntryCreate',

  // Invites
  InviteCreate = 'inviteCreate',
  InviteDelete = 'inviteDelete',

  // Presence & typing
  PresenceUpdate = 'presenceUpdate',
  TypingStart = 'typingStart',

  // Threads
  ThreadCreate = 'threadCreate',
  ThreadUpdate = 'threadUpdate',
  ThreadDelete = 'threadDelete',
  ThreadListSync = 'threadListSync',
  ThreadMembersUpdate = 'threadMembersUpdate',
  /** The bot's own thread membership changed. */
  ThreadMemberUpdate = 'threadMemberUpdate',

  // Webhooks
  WebhooksUpdate = 'webhooksUpdate',

  // Scheduled events (GuildScheduledEvents intent, 1 << 16)
  GuildScheduledEventCreate = 'guildScheduledEventCreate',
  GuildScheduledEventUpdate = 'guildScheduledEventUpdate',
  GuildScheduledEventDelete = 'guildScheduledEventDelete',
  GuildScheduledEventUserAdd = 'guildScheduledEventUserAdd',
  GuildScheduledEventUserRemove = 'guildScheduledEventUserRemove',

  // Auto moderation: rules need AutoModerationConfiguration (1 << 20), executions AutoModerationExecution (1 << 21).
  AutoModerationRuleCreate = 'autoModerationRuleCreate',
  AutoModerationRuleUpdate = 'autoModerationRuleUpdate',
  AutoModerationRuleDelete = 'autoModerationRuleDelete',
  AutoModerationActionExecution = 'autoModerationActionExecution',

  // Monetization (no intent needed)
  EntitlementCreate = 'entitlementCreate',
  EntitlementUpdate = 'entitlementUpdate',
  EntitlementDelete = 'entitlementDelete',

  // Interactions
  InteractionCreate = 'interactionCreate',

  // Lifecycle
  Ready = 'ready',
  Resumed = 'resumed',
  /** The bot's own user changed. */
  UserUpdate = 'userUpdate',

  // Every dispatch, including ones without a typed event.
  Raw = 'raw',
}

export const ALL_EVENTS: EventType[] = Object.values(EventType).filter(
  (e) => e !== EventType.Raw,
) as EventType[];
