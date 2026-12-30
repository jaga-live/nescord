import type { Logger } from '@nescord/rest';
import {
  type EventMeta,
  type GuildMessageDto,
  type InteractionDto,
  type InteractionOptionDto,
  type InteractionResolvedDto,
} from '@nescord/ws';
import type { Bot } from '../bot';
import { Checks } from '../checks';
import type {
  BeforeHook,
  Command,
  CommandErrorHandler,
  PermissionInput,
  PermissionName,
} from './define';
import {
  isReplyBody,
  slashResponder,
  textResponder,
  type BeforeContext,
  type CommandContext,
  type ReplyBody,
  type Responder,
  type Target,
} from './context';
import type { Cooldowns } from './cooldowns';
import { permissionBits, type CommandRegistry, type Leaf } from './registry';
import { channelPermissions, missing } from './permissions';
import { parseTextOptions, tokenize, usage } from './text-parser';

type Prefixes = string | string[];

export interface UnknownTextCommand {
  /** The prefix that matched (`''` when none was needed). */
  prefix: string;
  /** The first word after the prefix, lower-cased. */
  name: string;
  /** Everything after that word. */
  args: string;
}

export interface TextCommandOptions {
  /**
   * `'!'`, `['!', '?']`, or a function of the message for per-server or
   * per-member prefixes: `(message) => settings.prefixFor(message.guildId)`.
   * `''` accepts commands without a prefix; the longest matching prefix wins.
   */
  prefix?:
    Prefixes | ((message: GuildMessageDto) => Prefixes | Promise<Prefixes>);
  /** Also accept `@Bot command`. Default `true`. */
  mention?: boolean;
  /**
   * Runs when a prefix matched but no command has that name (custom replies,
   * keyword triggers). With an empty prefix every message reaches it.
   */
  onUnknown?: (message: GuildMessageDto, info: UnknownTextCommand) => unknown;
}

/** A context for building a message: no options yet, and no `command` for an unknown slash command. */
export type MessageContext = Omit<BeforeContext, 'command'> & {
  readonly command?: Command;
};

/** A reply, or `null` to stay silent. */
type MessageResult = ReplyBody | null | undefined;
type MessageBuilder<I> = (
  ctx: MessageContext,
  info: I,
) => MessageResult | Promise<MessageResult>;

/** The answers nescord gives on its own. Return `null` from one to stay silent. */
export interface CommandMessages {
  /** The user or the bot lacks permissions (names like `'BanMembers'`). */
  missingPermissions: MessageBuilder<{
    who: 'user' | 'bot';
    missing: PermissionName[];
  }>;
  /** An option is missing or not valid; text commands also get the usage line. */
  invalidOption: MessageBuilder<{ error: string; usage?: string }>;
  /** Text: no subcommand, or one that doesn't exist (`!ticket purge`). */
  unknownSubcommand: MessageBuilder<{ given?: string; usages: string[] }>;
  /** Text: the subcommand only exists as a slash command. */
  slashOnly: MessageBuilder<{ command: string }>;
  /** Slash: Discord sent a command the bot no longer has (removed or disabled). */
  unknownCommand: MessageBuilder<{ command: string }>;
  /** The command is on cooldown for this user, channel or server. */
  cooldown: MessageBuilder<{ retryAfter: number }>;
  /** A command threw and no `onError` answered it. */
  error: MessageBuilder<{ error: unknown }>;
}

export type AfterHook = (
  ctx: CommandContext<any>,
  result: { error?: unknown; ms: number },
) => unknown;

export type { CommandErrorHandler };

export interface RouterOptions {
  text?: TextCommandOptions;
  onError?: CommandErrorHandler;
  /** Runs before every command, ahead of each command's own `before`. Return `false` to stop. */
  before?: BeforeHook;
  /** Runs after every command that ran, with how long it took and any error (metrics, logs). */
  after?: AfterHook;
  /** Replace any of the answers nescord gives on its own. */
  messages?: Partial<CommandMessages>;
  /** Default `defer` for every command. */
  defer?: boolean | 'ephemeral';
}

const human = (names: string[]) =>
  names.map((name) => name.replace(/([a-z])([A-Z])/g, '$1 $2')).join(', ');

export const DEFAULT_MESSAGES: CommandMessages = {
  missingPermissions: (_, { who, missing }) => ({
    content: `${who === 'user' ? 'You' : 'I'} need ${human(missing)} to use this.`,
    ephemeral: true,
  }),
  invalidOption: (_, { error, usage }) => ({
    content: usage ? `${error}\nUsage: \`${usage}\`` : error,
    ephemeral: true,
  }),
  unknownSubcommand: (_, { usages }) =>
    `Usage:\n${usages.map((u) => `\`${u}\``).join('\n')}`,
  slashOnly: (_, { command }) => `Use \`/${command}\` instead.`,
  unknownCommand: () => ({
    content: 'This command is no longer available.',
    ephemeral: true,
  }),
  cooldown: (_, { retryAfter }) => ({
    content: `Slow down: try again in ${Math.ceil(retryAfter / 1000)}s.`,
    ephemeral: true,
  }),
  error: () => ({ content: 'Something went wrong.', ephemeral: true }),
};

const SINGLE_SHARD: EventMeta = { shardId: 0, shardCount: 1 };
const SLASH_COMMAND = 2;
const CHAT_INPUT = 1;
const SUBCOMMAND = 1;
const GROUP = 2;

type Base = Pick<
  CommandContext<any>,
  | 'source'
  | 'shardId'
  | 'shardCount'
  | 'prefix'
  | 'guildId'
  | 'channelId'
  | 'user'
  | 'member'
  | 'interaction'
  | 'message'
>;

type Ctx = CommandContext<any> & { options: Record<string, unknown> };

/** Runs slash and text commands. */
export class CommandRouter {
  private readonly messages: CommandMessages;

  constructor(
    private readonly bot: Bot,
    private readonly registry: CommandRegistry,
    private readonly logger: Logger,
    private readonly options: RouterOptions = {},
    private readonly cooldowns?: Cooldowns,
  ) {
    this.messages = { ...DEFAULT_MESSAGES, ...options.messages };
  }

  readonly onInteraction = (
    i: InteractionDto,
    meta: EventMeta = SINGLE_SHARD,
  ): Promise<void> | undefined => {
    if (i.type !== SLASH_COMMAND || i.data.type !== CHAT_INPUT) {
      return;
    }

    return this.runSlash(i, meta).catch(this.failed);
  };

  readonly onMessage = (
    message: GuildMessageDto,
    meta: EventMeta = SINGLE_SHARD,
  ): Promise<void> | undefined => {
    if (message.author?.bot || message.webhookId || !message.content) {
      return;
    }

    return this.runText(message, meta).catch(this.failed);
  };

  private readonly failed = (err: unknown): void =>
    this.logger.error('command failed', { err });

  private async runSlash(i: InteractionDto, meta: EventMeta): Promise<void> {
    const path = [i.data.name ?? ''];
    let given: InteractionOptionDto[] = i.data.options;

    if (given[0]?.type === GROUP) {
      const sub = given[0].options?.[0];

      path.push(given[0].name, sub?.name ?? '');
      given = sub?.options ?? [];
    } else if (given[0]?.type === SUBCOMMAND) {
      path.push(given[0].name);
      given = given[0].options ?? [];
    }

    const responder = slashResponder(this.bot, i);
    const leaf = this.registry.leaf(path);
    const ctx = this.context(responder, path, leaf, {
      source: 'slash',
      ...meta,
      prefix: '/',
      guildId: i.guildId ?? '',
      channelId: i.channelId ?? '',
      user: i.user,
      member: i.member,
      interaction: i,
    });

    if (!leaf?.slash) {
      this.logger.warn('unknown slash command', { command: path.join(' ') });

      return this.say(ctx, responder, 'unknownCommand', {
        command: path.join(' '),
      });
    }

    await this.guard(ctx, leaf, async () => {
      if (!(await this.runBefore(ctx, leaf.before))) {
        return;
      }

      const held = i.member?.permissions;

      if (ctx.guildId && held !== undefined) {
        const denied =
          lacking('user', leaf.userPermissions, BigInt(held)) ??
          lacking('bot', leaf.botPermissions, BigInt(i.appPermissions ?? 0));

        if (denied) {
          return this.say(ctx, responder, 'missingPermissions', denied);
        }
      }

      for (const o of given) {
        const def = leaf.options[o.name];
        const value = def && resolve(def.kind, o.value, i.data.resolved);

        if (value !== undefined) {
          ctx.options[o.name] = value;
        }
      }

      for (const [name, def] of Object.entries(leaf.options)) {
        if (def.required && ctx.options[name] === undefined) {
          return this.say(ctx, responder, 'invalidOption', {
            error:
              def.kind === 'member'
                ? `\`${name}\` must be a member of this server.`
                : `\`${name}\` is missing or not valid.`,
          });
        }
      }

      await this.execute(leaf, responder, ctx);
    });
  }

  private async runText(
    message: GuildMessageDto,
    meta: EventMeta,
  ): Promise<void> {
    const found = await this.stripPrefix(message);

    if (!found) {
      return;
    }

    const { prefix, rest } = found;
    const tokens = tokenize(rest);
    const command = tokens[0] && this.registry.byTextName(tokens[0].value);

    if (!command) {
      if (tokens[0] && this.options.text?.onUnknown) {
        await this.options.text.onUnknown(message, {
          prefix,
          name: tokens[0].value.toLowerCase(),
          args: tokens[1] ? rest.slice(tokens[1].start) : '',
        });
      }

      return;
    }

    const contexts = command.contexts ?? ['guild'];

    if (!contexts.includes(message.guildId ? 'guild' : 'dm')) {
      return;
    }

    const path = [command.name];
    let at = 1;
    let group: { before?: BeforeHook } | undefined;

    if ('subcommands' in command) {
      const found = command.subcommands[tokens[at]?.value.toLowerCase()];
      const child = found?.enabled === false ? undefined : found;

      if (child) {
        path.push(tokens[at++].value.toLowerCase());
      }

      if (child?.kind === 'group') {
        group = child;

        const sub = tokens[at]?.value.toLowerCase();

        if (
          sub &&
          child.subcommands[sub] &&
          child.subcommands[sub].enabled !== false
        ) {
          path.push(sub);
          at++;
        }
      }
    }

    const responder = textResponder(this.bot, message);
    const leaf = this.registry.leaf(path);
    const ctx = this.context(responder, path, leaf, {
      source: 'text',
      ...meta,
      prefix,
      guildId: message.guildId ?? '',
      channelId: message.channelId,
      user: message.author,
      member: message.member,
      message,
    });

    await this.guard(ctx, leaf, async () => {
      const hooks = leaf?.before ?? [command.before, group?.before];

      if (!(await this.runBefore(ctx, hooks))) {
        return;
      }

      if (!leaf) {
        const usages = this.usages(path);

        // Everything below is slash only.
        return usages.length
          ? this.say(ctx, responder, 'unknownSubcommand', {
              given: tokens[at]?.value,
              usages,
            })
          : this.say(ctx, responder, 'slashOnly', { command: path.join(' ') });
      }

      if (!leaf.text) {
        return this.say(ctx, responder, 'slashOnly', {
          command: path.join(' '),
        });
      }

      if (message.guildId) {
        const denied = await this.textPermissions(
          leaf,
          message,
          message.guildId,
        );

        if (denied) {
          return this.say(ctx, responder, 'missingPermissions', denied);
        }
      }

      const input = tokens[at] ? rest.slice(tokens[at].start) : '';
      const parsed = await parseTextOptions(
        this.bot,
        message,
        leaf.options,
        input,
      );

      if (!parsed.ok) {
        return this.say(ctx, responder, 'invalidOption', {
          error: parsed.error,
          usage: usage(path, leaf.options),
        });
      }

      Object.assign(ctx.options, parsed.values);
      await this.execute(leaf, responder, ctx);
    });
  }

  private context(
    responder: Responder,
    path: string[],
    leaf: Leaf | undefined,
    base: Base,
  ): Ctx {
    const bot = this.bot;
    const command = leaf?.command ?? this.registry.byName(path[0]);
    const targetId = (t: Target) => (typeof t === 'string' ? t : t.id);
    const guild = base.guildId;
    // undefined: the command's user, null: anyone.
    const asker = (userId?: string | null) =>
      userId === undefined ? base.user.id : (userId ?? undefined);
    const ctx: Ctx = {
      ...base,
      bot,
      name: path.join(' '),
      path: Object.freeze([...path]),
      command: command!,
      category: command?.category,
      meta: leaf?.meta ?? Object.freeze({ ...command?.meta }),
      options: {},
      get replied() {
        return responder.replied;
      },
      reply: (body) => responder.reply(body),
      send: (body) => responder.send(body),
      editReply: (body) => responder.edit(body),
      deleteReply: () => responder.delete(),
      defer: (o) => responder.defer(Boolean(o?.ephemeral)),
      followUp: (body) => responder.followUp(body),
      showModal: (modal) => responder.modal(modal),
      awaitMessage: (o = {}) =>
        bot.awaitMessage({
          channelId: base.channelId,
          ...o,
          userId: asker(o.userId),
        }),
      awaitComponent: (o = {}) =>
        bot.awaitComponent({ ...o, userId: asker(o.userId) }),
      awaitModal: (o = {}) => bot.awaitModal({ ...o, userId: asker(o.userId) }),
      async hasPermission(permissions, channelId) {
        if (!guild) {
          return false;
        }

        const given = base.interaction?.member?.permissions;
        const held =
          given !== undefined && (!channelId || channelId === base.channelId)
            ? BigInt(given)
            : await channelPermissions(
                bot,
                guild,
                channelId ?? base.channelId,
                base.user.id,
                base.member?.roles,
              );

        return hasAll(permissions, held);
      },
      async botHasPermission(permissions, channelId) {
        const given = base.interaction?.appPermissions;

        if (
          given !== undefined &&
          (!channelId || channelId === base.channelId)
        ) {
          return hasAll(permissions, BigInt(given));
        }

        const me = guild ? await bot.users.me() : null;

        return me
          ? hasAll(
              permissions,
              await channelPermissions(
                bot,
                guild,
                channelId ?? base.channelId,
                me.id,
              ),
            )
          : false;
      },
      isGuildOwner: async (target) =>
        Boolean(guild) &&
        Checks.isGuildOwner(
          bot,
          guild,
          target ? targetId(target) : base.user.id,
        ),
      outranks: async (target) =>
        Boolean(guild) &&
        Checks.outranks(bot, guild, base.user.id, targetId(target)),
      botOutranks: async (target) =>
        Boolean(guild) && Checks.botOutranks(bot, guild, targetId(target)),
      outranksRole: async (role) =>
        Boolean(guild) &&
        Checks.outranksRole(bot, guild, base.user.id, targetId(role)),
      botOutranksRole: async (role) =>
        Boolean(guild) && Checks.botOutranksRole(bot, guild, targetId(role)),
      canModerate: async (target) =>
        Boolean(guild) &&
        Checks.canModerate(bot, guild, base.user.id, targetId(target)),
      canManageRole: async (role) =>
        Boolean(guild) &&
        Checks.canManageRole(bot, guild, base.user.id, targetId(role)),
    };

    return ctx;
  }

  /** Runs `body`; errors from hooks and the command go through the error handlers. */
  private async guard(
    ctx: Ctx,
    leaf: Leaf | undefined,
    body: () => Promise<unknown>,
  ): Promise<void> {
    await Promise.resolve()
      .then(body)
      .catch((err) => this.fail(err, ctx, leaf));
  }

  private async runBefore(
    ctx: Ctx,
    hooks: ReadonlyArray<BeforeHook | undefined>,
  ): Promise<boolean> {
    for (const hook of [this.options.before, ...hooks]) {
      // A hook that answered the user has decided too: `before: (ctx) => ok || ctx.reply('No')`.
      if (hook && ((await hook(ctx)) === false || ctx.replied)) {
        return false;
      }
    }

    return true;
  }

  private async execute(leaf: Leaf, responder: Responder, ctx: Ctx) {
    if (leaf.cooldowns.length && this.cooldowns) {
      const retryAfter = await this.cooldowns.use(leaf.cooldowns, {
        guildId: ctx.guildId,
        channelId: ctx.channelId,
        userId: ctx.user.id,
      });

      if (retryAfter > 0) {
        return this.say(ctx, responder, 'cooldown', { retryAfter });
      }
    }

    const defer = leaf.defer ?? this.options.defer;

    if (defer) {
      await responder.defer(defer === 'ephemeral');
    }

    // One clock read before and after, only when someone listens.
    const started = this.options.after ? performance.now() : 0;
    let error: unknown;

    await Promise.resolve()
      .then(() => leaf.run(ctx))
      .then(async (result) => {
        if (!responder.replied && isReplyBody(result)) {
          await responder.reply(result);
        }
      })
      .catch(async (err) => {
        error = err;
        await this.fail(err, ctx, leaf);
      });

    if (this.options.after) {
      await Promise.resolve()
        .then(() =>
          this.options.after!(ctx, {
            ...(error !== undefined && { error }),
            ms: Math.round(performance.now() - started),
          }),
        )
        .catch((err) =>
          this.logger.error('commands.after failed', {
            command: ctx.name,
            err,
          }),
        );
    }
  }

  private async say<K extends keyof CommandMessages>(
    ctx: Ctx,
    responder: Responder,
    kind: K,
    info: Parameters<CommandMessages[K]>[1],
  ): Promise<void> {
    const build = this.messages[kind] as MessageBuilder<typeof info>;
    const body = await build(ctx, info);

    if (body) {
      await responder.reply(body);
    }
  }

  private async fail(err: unknown, ctx: Ctx, leaf?: Leaf): Promise<void> {
    const handlers = [...(leaf?.errorHandlers ?? [])];

    if (this.options.onError) {
      handlers.push(this.options.onError);
    }

    for (const handler of handlers) {
      const handled = await Promise.resolve()
        .then(() => handler(err, ctx))
        .catch((e) => {
          this.logger.error('command onError failed', {
            command: ctx.name,
            err: e,
          });

          return true;
        });

      if (handled !== false) {
        return;
      }
    }

    this.logger.error('command failed', { command: ctx.name, err });

    const body = await Promise.resolve()
      .then(() => this.messages.error(ctx, { error: err }))
      .catch(() => undefined);

    if (body) {
      await ctx.followUp(body).catch(() => undefined);
    }
  }

  private async stripPrefix(
    message: GuildMessageDto,
  ): Promise<{ prefix: string; rest: string } | undefined> {
    const { text = {} } = this.options;
    const content = message.content;
    const prefixes: string[] = [];

    if (text.mention !== false && content.startsWith('<@')) {
      const me = await this.bot.users.me();

      if (me) {
        prefixes.push(`<@${me.id}>`, `<@!${me.id}>`);
      }
    }

    const custom =
      typeof text.prefix === 'function'
        ? await text.prefix(message)
        : text.prefix;

    prefixes.push(
      ...[custom ?? []].flat().filter((p) => typeof p === 'string'),
    );

    const lower = content.toLowerCase();
    const hit = prefixes
      .sort((a, b) => b.length - a.length)
      .find((p) => lower.startsWith(p.toLowerCase()));

    if (hit === undefined) {
      return undefined;
    }

    // A mention reads as "@Bot " in help text built from ctx.prefix.
    const prefix = hit.startsWith('<@') && hit.endsWith('>') ? `${hit} ` : hit;

    return { prefix, rest: content.slice(hit.length).trim() };
  }

  private async textPermissions(
    leaf: Leaf,
    message: GuildMessageDto,
    guildId: string,
  ): Promise<{ who: 'user' | 'bot'; missing: PermissionName[] } | undefined> {
    const { channelId } = message;

    if (leaf.userPermissions) {
      const held = await channelPermissions(
        this.bot,
        guildId,
        channelId,
        message.authorId,
        message.member?.roles,
      );
      const denied = lacking('user', leaf.userPermissions, held);

      if (denied) {
        return denied;
      }
    }

    if (leaf.botPermissions) {
      const me = await this.bot.users.me();
      const held = me
        ? await channelPermissions(this.bot, guildId, channelId, me.id)
        : 0n;

      return lacking('bot', leaf.botPermissions, held);
    }

    return undefined;
  }

  private usages(path: string[]): string[] {
    const prefix = path.join(' ');

    return this.registry
      .allLeaves()
      .filter(
        (leaf) =>
          leaf.text && `${leaf.path.join(' ')} `.startsWith(`${prefix} `),
      )
      .map((leaf) => usage(leaf.path, leaf.options));
  }
}

function lacking(
  who: 'user' | 'bot',
  needed: bigint,
  held: bigint,
): { who: 'user' | 'bot'; missing: PermissionName[] } | undefined {
  const names = missing(needed, held);

  return names.length ? { who, missing: names } : undefined;
}

function hasAll(
  permissions: PermissionInput | PermissionInput[],
  held: bigint,
): boolean {
  return missing(permissionBits([permissions].flat()), held).length === 0;
}

function resolve(
  kind: string,
  value: unknown,
  resolved: InteractionResolvedDto,
): unknown {
  const id = String(value);

  switch (kind) {
    case 'user':
      return resolved.users[id];
    case 'member':
      return resolved.members[id];
    case 'channel':
      return resolved.channels[id];
    case 'role':
      return resolved.roles[id];
    case 'attachment':
      return resolved.attachments[id];
    default:
      return value;
  }
}
