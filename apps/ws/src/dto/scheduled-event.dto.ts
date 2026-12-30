import type {
  APIGuildScheduledEvent,
  GatewayGuildScheduledEventUserAddDispatchData,
} from 'discord-api-types/v10';
import type { CamelCased } from './util';

export type GuildScheduledEventDto = CamelCased<APIGuildScheduledEvent>;
export type GuildScheduledEventUserDto =
  CamelCased<GatewayGuildScheduledEventUserAddDispatchData>;
