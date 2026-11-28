import type { Logger } from '@nescord/rest';
import {
  UserDto,
  type EventMeta,
  type GuildMessageDto,
  type InteractionDto,
  type InteractionOptionDto,
  type InteractionResolvedDto,
} from '@nescord/ws';
import type { Bot } from '../bot';
import type { CommandErrorHandler } from './define';
import {
  slashResponder,
  textResponder,
  type CommandContext,
  type Responder,
} from './context';
import type { CommandRegistry, Leaf } from './registry';
import { channelPermissions, missing } from './permissions';
import { parseTextOptions, tokenize, usage } from './text-parser';

type Prefixes = string | string[];

export interface TextCommandOptions {
  /** e.g. `'!'`, `['!', '?']`, or per guild: `(guildId) => settings.prefix`. */
  prefix?: Prefixes | ((guildId: string) => Prefixes | Promise<Prefixes>);
  /** Also accept `@Bot command`. Default `true`. */
  mention?: boolean;
}

export type { CommandErrorHandler };

export interface RouterOptions {
  text?: TextCommandOptions;
  onError?: CommandErrorHandler;
}

const SINGLE_SHARD: EventMeta = { shardId: 0, shardCount: 1 };
const SLASH_COMMAND = 2;
const CHAT_INPUT = 1;
const SUBCOMMAND = 1;
const GROUP = 2;

/** Runs slash and text commands. */
export class CommandRouter {
  constructor(
    private readonly bot: Bot,
    private readonly registry: CommandRegistry,
    private readonly logger: Logger,
    private readonly options: RouterOptions = {},
  ) {}

  readonly onInteraction = (
    i: InteractionDto,
    meta: EventMeta = SINGLE_SHARD,
  ): Promise<void> | undefined => {
    if (i.type !== SLASH_COMMAND || i.data.commandType !== CHAT_INPUT) {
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

    if (!leaf?.slash) {
      this.logger.warn('unknown slash command', { command: path.join(' ') });
      await responder.reply({
        content: 'This command is no longer available.',
        ephemeral: true,
      });

      return;
    }

    const guildId = i.guildId ?? '';
    const values: Record<string, unknown> = {};

    for (const o of given) {
      const def = leaf.options[o.name];
      const value = def && resolve(def.kind, o.value, i.data.resolved);

      if (value !== undefined) {
        values[o.name] = value;
      }
    }

    for (const [name, def] of Object.entries(leaf.options)) {
      if (def.required && values[name] === undefined) {
        await responder.reply({
          content:
            def.kind === 'member'
              ? `\`${name}\` must be a member of this server.`
              : `\`${name}\` is missing or not valid.`,
          ephemeral: true,
        });

        return;
      }
    }

    if (guildId && i.memberPermissions !== null) {
      const denied =
        deny('You', leaf.userPermissions, BigInt(i.memberPermissions)) ??
        deny('I', leaf.botPermissions, BigInt(i.appPermissions));

      if (denied) {
        await responder.reply({ content: denied, ephemeral: true });

        return;
      }
    }

    await this.execute(leaf, responder, {
      source: 'slash',
      ...meta,
      options: values,
      guildId,
      channelId: i.channelId ?? '',
      user: i.user,
      member: i.member,
      interaction: i,
    });
  }

  private async runText(
    message: GuildMessageDto,
    meta: EventMeta,
  ): Promise<void> {
    const rest = await this.stripPrefix(message);

    if (rest === undefined) {
      return;
    }

    const tokens = tokenize(rest);
    const command = tokens[0] && this.registry.byTextName(tokens[0].value);

    if (!command) {
      return;
    }

    const contexts = command.contexts ?? ['guild'];

    if (!contexts.includes(message.guildId ? 'guild' : 'dm')) {
      return;
    }

    const responder = textResponder(this.bot, message);
    const path = [command.name];
    let at = 1;

    if ('subcommands' in command) {
      const child = command.subcommands[tokens[at]?.value.toLowerCase()];

      if (child) {
        path.push(tokens[at++].value.toLowerCase());
      }

      if (child?.kind === 'group') {
        const sub = tokens[at]?.value.toLowerCase();

        if (sub && child.subcommands[sub]) {
          path.push(sub);
          at++;
        }
      }
    }

    const leaf = this.registry.leaf(path);

    if (!leaf) {
      await responder.reply(`Usage:\n${this.subcommandList(path)}`);

      return;
    }

    if (!leaf.text) {
      await responder.reply(`Use \`/${path.join(' ')}\` instead.`);

      return;
    }

    if (message.guildId) {
      const denied = await this.textPermissions(leaf, message, message.guildId);

      if (denied) {
        await responder.reply(denied);

        return;
      }
    }

    const input = tokens[at] ? rest.slice(tokens[at].start) : '';
    const parsed = await parseTextOptions(
      this.bot,
      message,
      leaf.options,
      input,
    );

    if ('error' in parsed) {
      await responder.reply(
        `${parsed.error}\nUsage: \`${usage(path, leaf.options)}\``,
      );

      return;
    }

    await this.execute(leaf, responder, {
      source: 'text',
      ...meta,
      options: parsed.values,
      guildId: message.guildId ?? '',
      channelId: message.channelId,
      user: message.author ?? new UserDto({ id: message.authorId }),
      member: message.member,
      message,
    });
  }

  private async execute(
    leaf: Leaf,
    responder: Responder,
    base: Pick<
      CommandContext<any>,
      | 'source'
      | 'shardId'
      | 'shardCount'
      | 'options'
      | 'guildId'
      | 'channelId'
      | 'user'
      | 'member'
      | 'interaction'
      | 'message'
    >,
  ): Promise<void> {
    const ctx: CommandContext<any> = {
      ...base,
      bot: this.bot,
      name: leaf.path.join(' '),
      get replied() {
        return responder.replied;
      },
      reply: (body) => responder.reply(body),
      defer: (o) => responder.defer(Boolean(o?.ephemeral)),
      followUp: (body) => responder.followUp(body),
    };

    await Promise.resolve()
      .then(() => leaf.run(ctx))
      .catch((err) => this.fail(err, ctx, leaf));
  }

  private async fail(
    err: unknown,
    ctx: CommandContext<any>,
    leaf?: Leaf,
  ): Promise<void> {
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
    await ctx
      .followUp({ content: 'Something went wrong.', ephemeral: true })
      .catch(() => undefined);
  }

  private async stripPrefix(
    message: GuildMessageDto,
  ): Promise<string | undefined> {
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
        ? await text.prefix(message.guildId ?? '')
        : text.prefix;

    prefixes.push(...[custom ?? []].flat().filter(Boolean));

    const hit = prefixes.find((p) =>
      content.toLowerCase().startsWith(p.toLowerCase()),
    );

    return hit === undefined ? undefined : content.slice(hit.length).trim();
  }

  private async textPermissions(
    leaf: Leaf,
    message: GuildMessageDto,
    guildId: string,
  ): Promise<string | undefined> {
    const { channelId } = message;

    if (leaf.userPermissions) {
      const held = await channelPermissions(
        this.bot,
        guildId,
        channelId,
        message.authorId,
        message.member?.roles,
      );
      const denied = deny('You', leaf.userPermissions, held);

      if (denied) {
        return denied;
      }
    }

    if (leaf.botPermissions) {
      const me = await this.bot.users.me();
      const held = me
        ? await channelPermissions(this.bot, guildId, channelId, me.id)
        : 0n;

      return deny('I', leaf.botPermissions, held);
    }

    return undefined;
  }

  private subcommandList(path: string[]): string {
    const prefix = path.join(' ');
    const lines: string[] = [];

    for (const leaf of this.registry.allLeaves()) {
      if (leaf.text && `${leaf.path.join(' ')} `.startsWith(`${prefix} `)) {
        lines.push(`\`${usage(leaf.path, leaf.options)}\``);
      }
    }

    return lines.join('\n');
  }
}

function deny(
  who: 'You' | 'I',
  needed: bigint,
  held: bigint,
): string | undefined {
  const lacking = missing(needed, held);

  return lacking.length
    ? `${who} need ${lacking.join(', ')} to use this.`
    : undefined;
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
