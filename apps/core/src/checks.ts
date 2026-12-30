import type { Bot } from './bot';
import { channelPermissions } from './commands/permissions';
import { permissionBits } from './commands/registry';
import type { PermissionInput } from './commands/define';

interface Rank {
  position: number;
  id: string;
}

const OWNER: Rank = { position: Number.POSITIVE_INFINITY, id: '0' };
const NO_ROLE: Rank = { position: 0, id: '' };

/**
 * Yes/no checks commands often need, built on the cache-first resources: each
 * lookup reads the configured store and only asks Discord on a miss. What to
 * do about a "no" (reply, log, skip) is up to the caller. The combined checks
 * (`canModerate`, `canManageRole`) are made of the single ones, so call those
 * when you want a different message for each case. Inside a command,
 * `ctx.canModerate(target)` and friends call these for the user and the bot.
 *
 * Roles compare the way Discord does: by position, and on equal positions the
 * older role (lower id) is higher. The server owner outranks everyone. Users
 * who aren't members count as having no roles.
 */
export class Checks {
  /** Whether the user owns the server. */
  static async isGuildOwner(
    bot: Bot,
    guildId: string,
    userId: string,
  ): Promise<boolean> {
    return (await bot.guilds.get(guildId))?.ownerId === userId;
  }

  /** Position of the member's highest role: 0 for no roles, `Infinity` for the owner. */
  static async highestRole(
    bot: Bot,
    guildId: string,
    userId: string,
  ): Promise<number> {
    const [rank] = await ranks(bot, guildId, [userId]);

    return rank.position;
  }

  /** Whether `actor`'s highest role is above `target`'s. Never true for yourself. */
  static async outranks(
    bot: Bot,
    guildId: string,
    actorId: string,
    targetId: string,
  ): Promise<boolean> {
    if (actorId === targetId) {
      return false;
    }

    const [actor, target] = await ranks(bot, guildId, [actorId, targetId]);

    return above(actor, target);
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

  /** Whether the role is below `actor`'s highest role (always, for the owner). False for an unknown role. */
  static async outranksRole(
    bot: Bot,
    guildId: string,
    actorId: string,
    roleId: string,
  ): Promise<boolean> {
    const [role, [actor]] = await Promise.all([
      bot.roles.get(guildId, roleId),
      ranks(bot, guildId, [actorId]),
    ]);

    return Boolean(role) && above(actor, role!);
  }

  /** Whether the role is below the bot's highest role. */
  static async botOutranksRole(
    bot: Bot,
    guildId: string,
    roleId: string,
  ): Promise<boolean> {
    const me = await bot.users.me();

    return me ? Checks.outranksRole(bot, guildId, me.id, roleId) : false;
  }

  /**
   * Whether the user has every permission given, in the channel when
   * `channelId` is given (channel overwrites apply) and server-wide otherwise.
   * Owners and Administrators have them all.
   */
  static async hasPermission(
    bot: Bot,
    guildId: string,
    userId: string,
    permissions: PermissionInput | PermissionInput[],
    channelId?: string,
  ): Promise<boolean> {
    const needed = permissionBits([permissions].flat());
    const held = await channelPermissions(bot, guildId, channelId, userId);

    return (held & needed) === needed;
  }

  /**
   * Whether `actor` may kick, ban, time out or edit `target`, and the bot can
   * too. All of: the target is not the actor, not the owner and not the bot,
   * and both `outranks` and `botOutranks` hold. For a message per case, check
   * those yourself.
   */
  static async canModerate(
    bot: Bot,
    guildId: string,
    actorId: string,
    targetId: string,
  ): Promise<boolean> {
    const me = await bot.users.me();

    if (!me || actorId === targetId || me.id === targetId) {
      return false;
    }

    const [actor, target, mine] = await ranks(bot, guildId, [
      actorId,
      targetId,
      me.id,
    ]);

    return target !== OWNER && above(actor, target) && above(mine, target);
  }

  /**
   * Whether `actor` may give, take or edit the role, and the bot can too. All
   * of: the role exists, isn't `@everyone` or managed by an integration
   * (`role.managed`), and both `outranksRole` and `botOutranksRole` hold.
   */
  static async canManageRole(
    bot: Bot,
    guildId: string,
    actorId: string,
    roleId: string,
  ): Promise<boolean> {
    const [role, me] = await Promise.all([
      roleId === guildId ? null : bot.roles.get(guildId, roleId),
      bot.users.me(),
    ]);

    if (!role || role.managed || !me) {
      return false;
    }

    const [actor, mine] = await ranks(bot, guildId, [actorId, me.id]);

    return above(actor, role) && above(mine, role);
  }
}

/** Each user's highest role, reading the guild and its roles once. */
async function ranks(
  bot: Bot,
  guildId: string,
  userIds: string[],
): Promise<Rank[]> {
  const [guild, roles, members] = await Promise.all([
    bot.guilds.get(guildId),
    bot.roles.list(guildId),
    Promise.all(userIds.map((id) => bot.members.get(guildId, id))),
  ]);

  return userIds.map((id, i) => {
    if (guild?.ownerId === id) {
      return OWNER;
    }

    const held = new Set(members[i]?.roles);

    return (roles ?? [])
      .filter((role) => held.has(role.id))
      .reduce<Rank>((top, role) => (above(role, top) ? role : top), NO_ROLE);
  });
}

function above(a: Rank, b: Rank): boolean {
  if (a.position !== b.position) {
    return a.position > b.position;
  }

  return a.id !== '' && b.id !== '' && a.id !== b.id
    ? BigInt(a.id) < BigInt(b.id)
    : false;
}
