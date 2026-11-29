import { PermissionFlagsBits } from 'discord-api-types/v10';
import type { Bot } from '../bot';
import type { PermissionName } from './define';
import { permissionNames } from './registry';

export const ALL_PERMISSIONS = Object.values(PermissionFlagsBits).reduce(
  (all, bit) => all | bit,
  0n,
);

const THREAD_TYPES = new Set([10, 11, 12]);

/**
 * A member's permissions in a channel, the way Discord computes them: owner,
 * then @everyone and role permissions, Administrator, then channel overwrites
 * (@everyone, roles, member). Threads use their parent channel's overwrites.
 * Without a channel id the result is guild-wide.
 */
export async function channelPermissions(
  bot: Bot,
  guildId: string,
  channelId: string | undefined,
  memberId: string,
  memberRoles?: string[],
): Promise<bigint> {
  const guild = await bot.guilds.get(guildId);

  if (guild?.ownerId === memberId) {
    return ALL_PERMISSIONS;
  }

  const roles = (await bot.roles.list(guildId)) ?? [];
  const roleIds =
    memberRoles ?? (await bot.members.get(guildId, memberId))?.roles ?? [];
  const held = new Set(roleIds);
  let perms = 0n;

  for (const role of roles) {
    if (role.id === guildId || held.has(role.id)) {
      perms |= BigInt(role.permissions);
    }
  }

  if (perms & PermissionFlagsBits.Administrator) {
    return ALL_PERMISSIONS;
  }

  let channel = channelId ? await bot.channels.get(channelId) : null;

  if (channel && THREAD_TYPES.has(channel.type) && channel.parentId) {
    channel = await bot.channels.get(channel.parentId);
  }

  const overwrites = channel?.permissionOverwrites ?? [];
  const apply = (allow: string, deny: string) => {
    perms = (perms & ~BigInt(deny || 0)) | BigInt(allow || 0);
  };
  const everyone = overwrites.find((o) => o.id === guildId);

  if (everyone) {
    apply(everyone.allow, everyone.deny);
  }

  let allow = 0n;
  let deny = 0n;

  for (const o of overwrites) {
    if (o.type === 0 && held.has(o.id)) {
      allow |= BigInt(o.allow || 0);
      deny |= BigInt(o.deny || 0);
    }
  }

  apply(allow.toString(), deny.toString());

  const own = overwrites.find((o) => o.type === 1 && o.id === memberId);

  if (own) {
    apply(own.allow, own.deny);
  }

  return perms;
}

/** Names of the permissions in `needed` that `held` lacks (`'BanMembers'`). */
export function missing(needed: bigint, held: bigint): PermissionName[] {
  if (held & PermissionFlagsBits.Administrator) {
    return [];
  }

  return permissionNames(needed & ~held);
}
