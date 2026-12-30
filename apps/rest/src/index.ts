export { RestClient } from './rest-client';
export { route } from './services/base.service';
export type {
  RestClientOptions,
  RequestOptions,
  RequestMethod,
  RestRequest,
} from './rest-client';
export { RestProxy } from './rest-proxy';
export type { RestProxyOptions } from './rest-proxy';
export { DiscordAPIError, HTTPError, RateLimitError } from '@discordjs/rest';
export type { RawFile } from '@discordjs/rest';
export { defaultLogger } from './logger';
export type { Logger, LogLevel } from './logger';

export type {
  SendMessageBody,
  ListMessagesQuery,
} from './services/message.service';
export type { UpdateMemberBody } from './services/member.service';
export type { CreateChannelBody } from './services/channel.service';
export type { CreateRoleBody } from './services/role.service';
export type { AuditLogQuery } from './services/guild.service';
