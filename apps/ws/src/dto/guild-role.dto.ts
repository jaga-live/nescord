import type { APIRole } from 'discord-api-types/v10';
import { camelize, type CamelCased } from './util';

export type GuildRoleDto = CamelCased<APIRole> & { guildId: string };

export interface GuildRoleDeleteDto {
  guildId: string;
  roleId: string;
}

export function toRole(role: APIRole, guildId: string): GuildRoleDto {
  return { ...camelize(role), guildId };
}
