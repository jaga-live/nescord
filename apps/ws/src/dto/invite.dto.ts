import type {
  GatewayInviteCreateDispatchData,
  GatewayInviteDeleteDispatchData,
} from 'discord-api-types/v10';
import type { CamelCased } from './util';

export type InviteCreateDto = Omit<
  CamelCased<GatewayInviteCreateDispatchData>,
  'guildId'
> & { guildId: string | null };

export type InviteDeleteDto = Omit<
  CamelCased<GatewayInviteDeleteDispatchData>,
  'guildId'
> & { guildId: string | null };
