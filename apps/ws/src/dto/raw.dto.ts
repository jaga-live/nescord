export interface RawEventDto {
  type: string;
  data: unknown;
  shardId: number;
}

export interface ChannelPinsUpdateDto {
  guildId: string | null;
  channelId: string;
  lastPinTimestamp: string | null;
}

export interface WebhooksUpdateDto {
  guildId: string;
  channelId: string;
}

export interface ReadyDto {
  userId: string;
  username: string;
  discriminator: string;
  applicationId: string;
  /** Guilds this shard will receive `guildCreate` for. */
  guildIds: string[];
  sessionId: string;
  resumeGatewayUrl: string;
  shardId: number;
  shardCount: number;
}
