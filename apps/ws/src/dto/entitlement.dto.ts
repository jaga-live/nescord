import type { APIEntitlement } from 'discord-api-types/v10';
import type { CamelCased } from './util';

export type EntitlementDto = Omit<CamelCased<APIEntitlement>, 'guildId'> & {
  guildId: string | null;
};
