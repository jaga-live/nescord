import type {
  GatewayChannelPinsUpdateDispatchData,
  GatewayReadyDispatchData,
  GatewayWebhooksUpdateDispatchData,
} from 'discord-api-types/v10';
import { camelize, type CamelCased } from './util';

export interface RawEventDto {
  type: string;
  data: unknown;
  shardId: number;
}

export type ChannelPinsUpdateDto = Omit<
  CamelCased<GatewayChannelPinsUpdateDispatchData>,
  'guildId'
> & { guildId: string | null };

export type WebhooksUpdateDto = CamelCased<GatewayWebhooksUpdateDispatchData>;

/** `guilds` lists the guilds this shard will receive `guildCreate` for. */
export type ReadyDto = CamelCased<GatewayReadyDispatchData> & {
  shardId: number;
  shardCount: number;
};

export function toReady(
  ready: GatewayReadyDispatchData,
  shardId: number,
): ReadyDto {
  // Picked one by one: READY also carries many fields meant for user clients.
  const { v, user, guilds, session_id, resume_gateway_url } = ready;
  const { shard, application } = ready;

  return {
    ...camelize({
      v,
      user,
      guilds,
      session_id,
      resume_gateway_url,
      shard,
      application,
    }),
    shardId,
    shardCount: shard?.[1] ?? 1,
  };
}
