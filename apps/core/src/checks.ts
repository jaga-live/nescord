import type { Bot } from './bot';
import { channelPermissions } from './commands/permissions';
import { permissionBits } from './commands/registry';
import type { PermissionInput } from './commands/define';

/**
 * Checks commands often need, built on the cache-first resources: each lookup
 * reads the configured store and only asks Discord on a miss. They only answer
 * yes or no; what to do about it (reply, log, skip) is up to the caller.
 */
export class Checks {
  /** Whether the user owns the guild (owners outrank everyone). */
  static async isGuildOwner(
    bot: Bot,
    guildId: string,
    userId: string,
  ): Promise<boolean> {
    return (await bot.guilds.get(guildId))?.ownerId === userId;
  }

  /**
   * Position of the member's highest role (0 for no roles, `Infinity` for the
   * guild owner), the number Discord compares for kick, ban and role changes.
   * A user who isn't in the guild counts as 0.
   */
  static async highestRole(
    bot: Bot,
    guildId: string,
    userId: string,
  ): Promise<number> {
    if (await Checks.isGuildOwner(bot, guildId, userId)) {
      return Number.POSITIVE_INFINITY;
    }

    const member = await bot.members.get(guildId, userId);
    const roles = (await bot.roles.list(guildId)) ?? [];
    const held = new Set(member?.roles);

    return roles
      .filter((role) => held.has(role.id))
      .reduce((top, role) => Math.max(top, role.position), 0);
  }

  /** Whether `actor`'s highest role is above `target`'s. Equal roles don't outrank. */
  static async outranks(
    bot: Bot,
    guildId: string,
    actorId: string,
    targetId: string,
  ): Promise<boolean> {
    if (actorId === targetId) {
      return false;
    }

    const [actor, target] = await Promise.all([
      Checks.highestRole(bot, guildId, actorId),
      Checks.highestRole(bot, guildId, targetId),
    ]);

    return actor > target;
  }

  /** Whether the bot's highest role is above the target's. */
  static async botOutranks(
    bot: Bot,
    guildId: string,
    targetId: string,
  ): Promise<boolean> {
    const me = await bot.users.me();

    return me ? Checks.outranks(bot, guildId, me.id, targetId) : false;
  }

  /**
   * Whether the user has every permission, in the channel when `channelId` is
   * given (channel overwrites apply) and guild-wide otherwise.
   */
  static async hasPermissions(
    bot: Bot,
    guildId: string,
    userId: string,
    permissions: PermissionInput[],
    channelId?: string,
  ): Promise<boolean> {
    const needed = permissionBits(permissions);
    const held = await channelPermissions(bot, guildId, channelId, userId);

    return (held & needed) === needed;
  }
}
