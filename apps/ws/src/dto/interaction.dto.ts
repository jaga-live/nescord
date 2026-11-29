import type {
  APIInteraction,
  APIApplicationCommandInteractionDataOption,
  APIInteractionDataResolved,
  APIMessage,
  APIUser,
} from 'discord-api-types/v10';
import { toChannel, type GuildChannelDto } from './guild-channel.dto';
import { toMember, toUser, type GuildMemberDto } from './guild-member.dto';
import type { UserDto } from './guild-member.dto';
import {
  toMessage,
  type GuildMessageDto,
  type MessageAttachmentDto,
} from './guild-message.dto';
import { toRole, type GuildRoleDto } from './guild-role.dto';
import { camelize, type CamelCased, type Flat } from './util';

type Interaction = Flat<CamelCased<APIInteraction>>;
type Data = Flat<CamelCased<NonNullable<APIInteraction['data']>>>;
type Option = Flat<CamelCased<APIApplicationCommandInteractionDataOption>>;

export type InteractionOptionDto = Omit<Option, 'options'> & {
  options?: InteractionOptionDto[];
};

/** Objects referenced by options, select menus or a context-menu target, keyed by id. */
export interface InteractionResolvedDto {
  users: Record<string, UserDto>;
  members: Record<string, GuildMemberDto>;
  roles: Record<string, GuildRoleDto>;
  channels: Record<string, GuildChannelDto>;
  attachments: Record<string, MessageAttachmentDto>;
  messages: Record<string, GuildMessageDto>;
}

/**
 * Discord's `data` for every interaction type in one object, so most fields are
 * optional: `name` and `type` (command type) for commands, `customId` for
 * components and modals.
 */
export type InteractionDataDto = Omit<
  Data,
  'options' | 'resolved' | 'values'
> & {
  options: InteractionOptionDto[];
  resolved: InteractionResolvedDto;
  /** Select menu choices. */
  values: string[];
  /** Modal submit: input `customId` → value. */
  fields: Record<string, string | string[] | boolean | null>;
};

export type InteractionDto = Omit<
  Interaction,
  'data' | 'member' | 'user' | 'message' | 'guildId' | 'channelId'
> & {
  /** `null` in DMs. */
  guildId: string | null;
  channelId: string | null;
  /** The invoking user, in guilds and DMs alike. */
  user: UserDto;
  /** `null` in DMs. `member.permissions` are theirs in this channel. */
  member: GuildMemberDto | null;
  /** The message a component was on. */
  message: GuildMessageDto | null;
  data: InteractionDataDto;
};

export function toInteraction(interaction: APIInteraction): InteractionDto {
  const i = interaction as Flat<APIInteraction>;
  const guildId = i.guild_id ?? null;
  const data = (i.data ?? {}) as Flat<NonNullable<APIInteraction['data']>>;
  const invoker = i.member?.user ?? i.user ?? ({} as APIUser);

  return {
    ...(camelize(i) as unknown as InteractionDto),
    guildId,
    channelId: i.channel?.id ?? i.channel_id ?? null,
    user: toUser(invoker),
    member: i.member ? toMember(i.member, guildId ?? '') : null,
    message: i.message ? toMessage(i.message as APIMessage) : null,
    data: {
      ...(camelize(data) as unknown as InteractionDataDto),
      options: camelize(
        'options' in data ? (data.options ?? []) : [],
      ) as unknown as InteractionOptionDto[],
      resolved: toResolved(
        'resolved' in data ? data.resolved : undefined,
        guildId ?? '',
      ),
      values: 'values' in data ? ((data.values as string[]) ?? []) : [],
      fields: modalFields('components' in data ? data.components : []),
    },
  };
}

function toResolved(
  resolved: (APIInteractionDataResolved & { messages?: object }) | undefined,
  guildId: string,
): InteractionResolvedDto {
  const r: any = resolved ?? {};
  const map = <T>(o: any, f: (v: any, id: string) => T): Record<string, T> =>
    Object.fromEntries(
      Object.entries(o ?? {}).map(([id, v]) => [id, f(v, id)]),
    );

  return {
    users: map(r.users, toUser),
    members: map(r.members, (m, id) => toMember(m, guildId, r.users?.[id])),
    roles: map(r.roles, (x) => toRole(x, guildId)),
    channels: map(r.channels, (c) => toChannel(c, guildId || null)),
    attachments: map(r.attachments, (a) => camelize(a)),
    messages: map(r.messages, toMessage),
  };
}

/** Collects every input from action rows and label components. */
function modalFields(components: any): InteractionDataDto['fields'] {
  const fields: InteractionDataDto['fields'] = {};
  const visit = (c: any): void => {
    if (!c) {
      return;
    }

    if (c.custom_id && (c.value !== undefined || c.values !== undefined)) {
      fields[c.custom_id] = c.value !== undefined ? c.value : c.values;
    }

    (c.components ?? []).forEach(visit);
    visit(c.component);
  };

  (components ?? []).forEach(visit);

  return fields;
}
