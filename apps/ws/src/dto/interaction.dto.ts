import { GuildChannelDto } from './guild-channel.dto';
import { GuildMemberDto, UserDto } from './guild-member.dto';
import {
  GuildMessageDto,
  type MessageAttachmentDto,
} from './guild-message.dto';
import { GuildRoleDto } from './guild-role.dto';
import { toAttachment } from './util';

export interface InteractionOptionDto {
  name: string;
  /** 1 subcommand, 2 group, 3 string, 4 integer, 5 boolean, 6 user, 7 channel, 8 role, 9 mentionable, 10 number, 11 attachment. */
  type: number;
  value?: string | number | boolean;
  /** Autocomplete: the option the user is typing in. */
  focused?: boolean;
  options?: InteractionOptionDto[];
}

/** Objects referenced by options, select menus or a context-menu target, keyed by id. */
export interface InteractionResolvedDto {
  users: Record<string, UserDto>;
  members: Record<string, GuildMemberDto>;
  roles: Record<string, GuildRoleDto>;
  channels: Record<string, GuildChannelDto>;
  attachments: Record<string, MessageAttachmentDto>;
  messages: Record<string, GuildMessageDto>;
}

export interface InteractionDataDto {
  /** Commands and autocomplete. */
  commandId: string | null;
  name: string | null;
  /** 1 chat input, 2 user, 3 message. */
  commandType: number | null;
  /** Context-menu target. */
  targetId: string | null;
  options: InteractionOptionDto[];
  resolved: InteractionResolvedDto;
  /** Components and modals. */
  customId: string | null;
  componentType: number | null;
  /** Select menu choices. */
  values: string[];
  /** Modal submit: input `customId` → value (select inputs give their values). */
  fields: Record<string, string | string[]>;
}

export class InteractionDto {
  id: string;
  applicationId: string;
  /** 1 ping, 2 command, 3 component, 4 autocomplete, 5 modal submit. */
  type: number;
  token: string;
  /** `null` in DMs. */
  guildId: string | null;
  channelId: string | null;
  /** The invoking user, in guilds and DMs alike. */
  user: UserDto;
  /** `null` in DMs. */
  member: GuildMemberDto | null;
  /** The invoking member's permissions in the channel, as a bitfield string. */
  memberPermissions: string | null;
  /** The bot's permissions in the channel, as a bitfield string. */
  appPermissions: string;
  locale: string | null;
  guildLocale: string | null;
  /** The message a component was on. */
  message: GuildMessageDto | null;
  data: InteractionDataDto;
  /** Raw Discord payload, for fields without a DTO. */
  raw: unknown;

  constructor(i: any) {
    const guildId = i.guild_id ?? null;
    const d = i.data ?? {};

    this.id = i.id;
    this.applicationId = i.application_id;
    this.type = i.type;
    this.token = i.token;
    this.guildId = guildId;
    this.channelId = i.channel?.id ?? i.channel_id ?? null;
    this.user = new UserDto(i.member?.user ?? i.user ?? {});
    this.member = i.member
      ? new GuildMemberDto({ ...i.member, guild_id: guildId })
      : null;
    this.memberPermissions = i.member?.permissions ?? null;
    this.appPermissions = String(i.app_permissions ?? '0');
    this.locale = i.locale ?? null;
    this.guildLocale = i.guild_locale ?? null;
    this.message = i.message ? new GuildMessageDto(i.message) : null;
    this.data = {
      commandId: (i.type === 2 || i.type === 4) && d.id ? d.id : null,
      name: d.name ?? null,
      commandType: d.type ?? null,
      targetId: d.target_id ?? null,
      options: d.options ?? [],
      resolved: resolved(d.resolved ?? {}, guildId),
      customId: d.custom_id ?? null,
      componentType: d.component_type ?? null,
      values: d.values ?? [],
      fields: modalFields(d.components ?? []),
    };
    this.raw = i;
  }
}

function resolved(r: any, guildId: string | null): InteractionResolvedDto {
  const map = <T>(o: any, f: (v: any, id: string) => T): Record<string, T> =>
    Object.fromEntries(
      Object.entries(o ?? {}).map(([id, v]) => [id, f(v, id)]),
    );
  const guild = guildId ?? '';

  return {
    users: map(r.users, (u) => new UserDto(u)),
    members: map(
      r.members,
      (m, id) =>
        new GuildMemberDto({ ...m, user: r.users?.[id], guild_id: guild }),
    ),
    roles: map(r.roles, (x) => new GuildRoleDto({ ...x, guild_id: guild })),
    channels: map(
      r.channels,
      (c) => new GuildChannelDto({ guild_id: guild, ...c }),
    ),
    attachments: map(r.attachments, toAttachment),
    messages: map(r.messages, (m) => new GuildMessageDto(m)),
  };
}

/** Collects text and select inputs from action rows and label components. */
function modalFields(components: any[]): Record<string, string | string[]> {
  const fields: Record<string, string | string[]> = {};
  const visit = (c: any): void => {
    if (!c) {
      return;
    }

    if (c.custom_id && (c.value !== undefined || c.values !== undefined)) {
      fields[c.custom_id] = c.value ?? c.values;
    }

    (c.components ?? []).forEach(visit);
    visit(c.component);
  };

  components.forEach(visit);

  return fields;
}
