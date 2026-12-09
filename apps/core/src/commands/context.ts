import { route, type SendMessageBody } from '@nescord/rest';
import type {
  GuildMemberDto,
  GuildMessageDto,
  InteractionDto,
  UserDto,
} from '@nescord/ws';
import type { APIModalInteractionResponseCallbackData } from 'discord-api-types/v10';
import type { Bot } from '../bot';
import type {
  AwaitComponentOptions,
  InteractionWait,
  AwaitMessageOptions,
  AwaitModalOptions,
} from '../collectors/collectors';
import type { Command, InferOptions, PermissionInput } from './define';

export interface ReplyOptions extends SendMessageBody {
  /** Only the user sees it. Slash only; text commands reply normally. */
  ephemeral?: boolean;
}

export type ReplyBody = string | ReplyOptions;

/** A user, member or role, or its id. */
export type Target = string | { id: string };

export interface CommandContext<O = {}> {
  readonly source: 'slash' | 'text';
  /** The shard this command came from. */
  readonly shardId: number;
  /** How many shards the bot runs in total. */
  readonly shardCount: number;
  readonly bot: Bot;
  /** Full name, e.g. `ticket create`. */
  readonly name: string;
  /** The same as a list, e.g. `['ticket', 'create']`. */
  readonly path: readonly string[];
  /** The top-level command definition, as you wrote it (`description`, `aliases`, ...). */
  readonly command: Command;
  /** The command's `category`. */
  readonly category?: string;
  /** `meta` of the command, group and subcommand merged (lower levels win). Read-only. */
  readonly meta: Readonly<Record<string, unknown>>;
  /**
   * The prefix that was typed: `'!'`, `''` when no prefix was needed, the
   * bot mention, or `'/'` for slash commands. Use it in help text.
   */
  readonly prefix: string;
  readonly options: InferOptions<O>;
  /** Empty in DMs. */
  readonly guildId: string;
  readonly channelId: string;
  readonly user: UserDto;
  /** `null` in DMs. */
  readonly member: GuildMemberDto | null;
  /** The interaction, for slash commands. */
  readonly interaction?: InteractionDto;
  /** The message, for text commands. */
  readonly message?: GuildMessageDto;
  /** True once a reply was sent. */
  readonly replied: boolean;
  /**
   * Answers the command; later calls send follow-ups. Text commands reply to
   * the user's message. Mentions are blocked unless `allowed_mentions` is set.
   */
  reply(body: ReplyBody): Promise<void>;
  /** Text: a plain message in the channel, not a reply. Slash: same as `reply`. */
  send(body: ReplyBody): Promise<void>;
  /** Changes the first answer (sends one when there is none yet). */
  editReply(body: ReplyBody): Promise<void>;
  /** Removes the first answer. */
  deleteReply(): Promise<void>;
  /** Slash: shows "thinking…" (allows up to 15 minutes). Text: shows typing. */
  defer(options?: { ephemeral?: boolean }): Promise<void>;
  followUp(body: ReplyBody): Promise<void>;
  /**
   * Opens a modal. Slash only, and only as the first answer (not after
   * `defer`). Its submit arrives as an `interactionCreate` event.
   */
  showModal(modal: APIModalInteractionResponseCallbackData): Promise<void>;
  /**
   * Waits for the next message from the command's user in this channel (or
   * from `userId`, or anyone with `userId: null`); `null` on timeout.
   * Start it before sending the prompt if the answer could come at once.
   */
  awaitMessage(
    options?: Partial<Omit<AwaitMessageOptions, 'userId'>> & {
      userId?: string | null;
    },
  ): Promise<GuildMessageDto | null>;
  /**
   * Waits for a click on a component that carries `wait.customId(name)`;
   * only the command's user unless `userId` is given (`null`: anyone), others
   * get the `denied` answer. `null` on timeout.
   */
  awaitComponent(
    options?: Omit<AwaitComponentOptions, 'userId'> & {
      userId?: string | null;
    },
  ): InteractionWait;
  /** Waits for the submit of a modal shown with `custom_id: wait.customId(name)`; only the command's user unless `userId` is given (`null`: anyone). `null` on timeout. */
  awaitModal(
    options?: Omit<AwaitModalOptions, 'userId'> & { userId?: string | null },
  ): InteractionWait;
  /**
   * Whether the user has every permission given, in this channel unless
   * another `channelId` is given. Always false in DMs.
   */
  hasPermission(
    permissions: PermissionInput | PermissionInput[],
    channelId?: string,
  ): Promise<boolean>;
  /** Whether the bot has every permission given, in this channel unless another `channelId` is given. */
  botHasPermission(
    permissions: PermissionInput | PermissionInput[],
    channelId?: string,
  ): Promise<boolean>;
  /** Whether `target` (default: the user) owns this server. */
  isGuildOwner(target?: Target): Promise<boolean>;
  /** Whether the user's highest role is above `target`'s (the owner outranks everyone). */
  outranks(target: Target): Promise<boolean>;
  /** Whether the bot's highest role is above `target`'s. */
  botOutranks(target: Target): Promise<boolean>;
  /** Whether `role` is below the user's highest role. */
  outranksRole(role: Target): Promise<boolean>;
  /** Whether `role` is below the bot's highest role. */
  botOutranksRole(role: Target): Promise<boolean>;
  /**
   * Whether the user and the bot may kick, ban, time out or edit `target`: not
   * the user, the owner or the bot, and both `outranks` and `botOutranks`.
   * Check those one by one for a message per case. False in DMs.
   */
  canModerate(target: Target): Promise<boolean>;
  /**
   * Whether the user and the bot may give, take or edit `role`: it exists,
   * isn't `@everyone` or managed, and both `outranksRole` and `botOutranksRole`.
   */
  canManageRole(role: Target): Promise<boolean>;
}

/** What `before` hooks get: everything but `options`, which are read after them. */
export type BeforeContext = Omit<CommandContext<any>, 'options'>;

const EPHEMERAL = 1 << 6;

export interface Responder {
  replied: boolean;
  reply(body: ReplyBody): Promise<void>;
  send(body: ReplyBody): Promise<void>;
  edit(body: ReplyBody): Promise<void>;
  delete(): Promise<void>;
  defer(ephemeral: boolean): Promise<void>;
  followUp(body: ReplyBody): Promise<void>;
  modal(modal: APIModalInteractionResponseCallbackData): Promise<void>;
}

/** A string or message body `run` may return to answer the command. */
export function isReplyBody(value: unknown): value is ReplyBody {
  if (typeof value === 'string') {
    return value.length > 0;
  }

  return (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype &&
    // A sent message (it has an id) returned from run is not sent again.
    !('id' in value) &&
    ['content', 'embeds', 'components', 'poll'].some((key) => key in value)
  );
}

export function toMessage(
  body: ReplyBody,
  ephemeral: boolean,
): SendMessageBody {
  const { ephemeral: wanted, ...rest }: ReplyOptions =
    typeof body === 'string' ? { content: body } : body;
  const flags = (rest.flags ?? 0) | (ephemeral && wanted ? EPHEMERAL : 0);

  return {
    allowed_mentions: { parse: [] },
    ...rest,
    ...(flags && { flags }),
  };
}

export function slashResponder(
  bot: Bot,
  interaction: InteractionDto,
): Responder {
  const { token, applicationId: appId } = interaction;
  const api = bot.rest.interaction;
  let state: 'none' | 'deferred' | 'replied' = 'none';
  // bot.respond turns a first answer that comes after nescord's own
  // acknowledgement into the matching edit, so state moves on either way.
  const responder: Responder = {
    get replied() {
      return state === 'replied';
    },
    async reply(body) {
      const data = toMessage(body, true);

      if (state === 'none') {
        await bot.respond(interaction, { type: 4, data });
        state = 'replied';

        return;
      }

      if (state === 'replied') {
        await api.sendFollowup(appId, token, data);
      } else {
        await api.editOriginalResponse(appId, token, data);
      }

      state = 'replied';
    },
    send: (body) => responder.reply(body),
    async edit(body) {
      if (state === 'none') {
        return responder.reply(body);
      }

      await api.editOriginalResponse(appId, token, toMessage(body, true));
      state = 'replied';
    },
    async delete() {
      if (state !== 'none') {
        await api.deleteOriginalResponse(appId, token);
      }
    },
    async defer(ephemeral) {
      if (state !== 'none') {
        return;
      }

      await bot.respond(interaction, {
        type: 5,
        data: ephemeral ? { flags: EPHEMERAL } : {},
      });
      state = 'deferred';
    },
    async followUp(body) {
      if (state !== 'replied') {
        return responder.reply(body);
      }

      await api.sendFollowup(appId, token, toMessage(body, true));
    },
    async modal(modal) {
      if (state !== 'none') {
        throw new Error('showModal must be the first answer to a command');
      }

      await bot.respond(interaction, { type: 9, data: modal });
      state = 'replied';
    },
  };

  return responder;
}

export function textResponder(bot: Bot, message: GuildMessageDto): Responder {
  let answer: string | undefined;
  let replied = false;
  const post = async (body: ReplyBody, reference: boolean) => {
    const data = toMessage(body, false);
    const sent = reference
      ? await bot.messages.reply(message, data)
      : await bot.messages.send(message.channelId, data);

    answer ??= sent.id;
    replied = true;
  };

  return {
    get replied() {
      return replied;
    },
    reply: (body) => post(body, !replied),
    send: (body) => post(body, false),
    async edit(body) {
      if (!answer) {
        return post(body, true);
      }

      await bot.messages.edit(
        message.channelId,
        answer,
        toMessage(body, false),
      );
    },
    async delete() {
      if (answer) {
        await bot.messages.delete(message.channelId, answer);
        answer = undefined;
      }
    },
    async defer() {
      await bot.rest.request(
        'POST',
        route`/channels/${message.channelId}/typing`,
      );
    },
    followUp: (body) => post(body, false),
    async modal() {
      throw new Error('Modals need a slash command');
    },
  };
}
