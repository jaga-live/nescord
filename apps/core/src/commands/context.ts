import type { SendMessageBody } from '@nescord/rest';
import type {
  GuildMemberDto,
  GuildMessageDto,
  InteractionDto,
  UserDto,
} from '@nescord/ws';
import type { Bot } from '../bot';
import type { InferOptions } from './define';

export interface ReplyOptions extends SendMessageBody {
  /** Only the user sees it. Slash only; text commands reply normally. */
  ephemeral?: boolean;
}

export type ReplyBody = string | ReplyOptions;

export interface CommandContext<O = {}> {
  readonly source: 'slash' | 'text';
  /** The shard this command came from. */
  readonly shardId: number;
  /** How many shards the bot runs in total. */
  readonly shardCount: number;
  readonly bot: Bot;
  /** Full name, e.g. `ticket create`. */
  readonly name: string;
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
  /** First call answers the command; later calls send follow-ups. Mentions are blocked unless `allowed_mentions` is set. */
  reply(body: ReplyBody): Promise<void>;
  /** Slash: shows "thinking…" (allows up to 15 minutes). Text: shows typing. */
  defer(options?: { ephemeral?: boolean }): Promise<void>;
  followUp(body: ReplyBody): Promise<void>;
}

const EPHEMERAL = 1 << 6;

export interface Responder {
  replied: boolean;
  reply(body: ReplyBody): Promise<void>;
  defer(ephemeral: boolean): Promise<void>;
  followUp(body: ReplyBody): Promise<void>;
}

function toMessage(body: ReplyBody, ephemeral: boolean): SendMessageBody {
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
  const { id, token, applicationId: appId } = interaction;
  const api = bot.rest.interaction;
  let state: 'none' | 'deferred' | 'replied' = 'none';
  const responder: Responder = {
    get replied() {
      return state === 'replied';
    },
    async reply(body) {
      const data = toMessage(body, true);

      if (state === 'none') {
        await api.createResponse(id, token, { type: 4, data });
      } else if (state === 'deferred') {
        await api.editOriginalResponse(appId, token, data);
      } else {
        await api.sendFollowup(appId, token, data);
      }

      state = 'replied';
    },
    async defer(ephemeral) {
      if (state !== 'none') {
        return;
      }

      await api.createResponse(id, token, {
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
  };

  return responder;
}

export function textResponder(bot: Bot, message: GuildMessageDto): Responder {
  let replied = false;

  return {
    get replied() {
      return replied;
    },
    async reply(body) {
      await bot.messages.reply(message, toMessage(body, false));
      replied = true;
    },
    async defer() {
      await bot.rest.request('POST', `/channels/${message.channelId}/typing`);
    },
    async followUp(body) {
      await bot.messages.send(message.channelId, toMessage(body, false));
      replied = true;
    },
  };
}
