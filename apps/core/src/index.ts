export { Bot, createBot } from './bot';
export type { BotOptions, BotRole, CommandsOptions, SplitOptions } from './bot';
export {
  command,
  group,
  option,
  subcommand,
  isCommand,
} from './commands/define';
export type {
  Command,
  CommandContextType,
  CommandOption,
  CommandPermissions,
  Group,
  GroupConfig,
  InferOptions,
  LeafCommandConfig,
  OptionKind,
  OptionMap,
  ParentCommandConfig,
  PermissionInput,
  PermissionName,
  Subcommand,
  SubcommandConfig,
} from './commands/define';
export type {
  CommandContext,
  ReplyBody,
  ReplyOptions,
} from './commands/context';
export {
  ChannelType,
  GatewayIntentBits,
  PermissionFlagsBits,
} from 'discord-api-types/v10';
export { Checks } from './checks';
export { CACHE_EVENTS } from './cache-sync';
export { loadCommands } from './commands/loader';
export { CommandRegistry } from './commands/registry';
export { CommandRouter } from './commands/router';
export type {
  CommandErrorHandler,
  RouterOptions,
  TextCommandOptions,
} from './commands/router';
export { parseSyncMode } from './commands/sync';
export type { SyncMode, SyncResult, SyncTarget } from './commands/sync';
export { Dispatcher } from './dispatcher';
export type { Handler } from './dispatcher';
export { EventServer } from './event-server';
export type { EventServerOptions } from './event-server';

export { Resource } from './resources/resource';
export type { FetchOptions } from './resources/resource';
export { Guilds } from './resources/guilds';
export { Channels } from './resources/channels';
export { Roles } from './resources/roles';
export { Members } from './resources/members';
export { Users } from './resources/users';
export { Messages } from './resources/messages';
export { AuditLogs } from './resources/audit-logs';
export { Bans } from './resources/bans';
export { VoiceStates } from './resources/voice-states';

export type { CacheStore, CacheSetOptions } from './cache/store';
export type { Duration } from './cache/duration';
export { parseDuration } from './cache/duration';
export { MemoryStore } from './cache/memory-store';
export type { MemoryStoreOptions } from './cache/memory-store';
export { scopeStore } from './cache/scoped-store';
export { RedisStore, redis } from './cache/redis-store';
export type {
  RedisCacheOptions,
  RedisClientLike,
  RedisStoreOptions,
} from './cache/redis-store';
export { MongoStore, mongo } from './cache/mongo-store';
export type {
  MongoCacheOptions,
  MongoDbLike,
  MongoStoreOptions,
} from './cache/mongo-store';
export { runCacheStoreConformance } from './cache/store-conformance';
export type { ConformanceOptions } from './cache/store-conformance';
export {
  memory,
  createResourceStores,
  DEFAULT_CACHED,
  DEFAULT_RESOURCE_LIMITS,
  RESOURCE_NAMES,
} from './cache/resource-cache';
export type {
  CacheOptions,
  ResourceCacheOptions,
  ResourceLimits,
  ResourceName,
  StoreFactory,
} from './cache/resource-cache';

export * from '@nescord/rest';
export * from '@nescord/ws';
export { defaultLogger } from '@nescord/rest';
export type { Logger, LogLevel } from '@nescord/rest';
