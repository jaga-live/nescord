import type {
  GuildChannelDto,
  GuildMemberDto,
  GuildRoleDto,
  MessageAttachmentDto,
  UserDto,
} from '@nescord/ws';
import type { PermissionFlagsBits } from 'discord-api-types/v10';
import type { BeforeContext, CommandContext } from './context';

export type PermissionName = keyof typeof PermissionFlagsBits;

/**
 * Handles an error thrown by a command. Return `false` to pass it on to the
 * next level (subcommand → group → command → `commands.onError` → default).
 */
export type CommandErrorHandler = (
  err: unknown,
  ctx: CommandContext<any>,
) => unknown;

/** A permission by name (`'BanMembers'`) or flag (`PermissionFlagsBits.BanMembers`). */
export type PermissionInput = PermissionName | bigint;

export interface CommandPermissions {
  /** The member needs all of these. For slash commands the top-level list also hides the command from members without them. */
  user?: PermissionInput[];
  /** The bot needs all of these in the channel. */
  bot?: PermissionInput[];
}

export type CommandContextType = 'guild' | 'dm' | 'privateChannel';

/**
 * Runs once the command is found, before permission checks, options and the
 * cooldown, so it can silence a command entirely (ignored channels, disabled
 * commands, blacklists). Return `false` to stop; answer the user yourself if
 * they should know why.
 */
export type BeforeHook = (ctx: BeforeContext) => unknown;

/** One part of what a cooldown window is counted for. */
export type CooldownScope = 'user' | 'channel' | 'guild';

export interface CooldownSettings {
  /** Length of the window. */
  seconds: number;
  /** Uses allowed per window. Default 1. */
  uses?: number;
  /**
   * Who shares one window. Combine parts in a list: `['guild', 'user']` (the
   * default) is each user in each server, `'user'` a user across all
   * servers, `'guild'` the whole server, `['channel', 'user']` each user in
   * each channel, `'channel'` the whole channel, `'global'` everyone. In DMs
   * the DM channel stands in for the server.
   */
  per?: CooldownScope | CooldownScope[] | 'global';
}

interface OptionValues {
  string: string;
  integer: number;
  number: number;
  boolean: boolean;
  user: UserDto;
  member: GuildMemberDto;
  channel: GuildChannelDto;
  role: GuildRoleDto;
  attachment: MessageAttachmentDto;
}

export type OptionKind = keyof OptionValues;

export interface OptionSettings {
  required?: boolean;
}

export interface StringSettings extends OptionSettings {
  minLength?: number;
  maxLength?: number;
  /** `{ Label: value }`. Text commands accept the value or the label. */
  choices?: Record<string, string>;
}

export interface NumberSettings extends OptionSettings {
  min?: number;
  max?: number;
  choices?: Record<string, number>;
}

export interface ChannelSettings extends OptionSettings {
  /** Discord channel types allowed, e.g. `[0]` for text channels. */
  types?: number[];
}

export interface CommandOption<
  K extends OptionKind = OptionKind,
  T = unknown,
  R extends boolean = boolean,
> {
  readonly kind: K;
  readonly description: string;
  readonly required: R;
  readonly settings: Omit<
    StringSettings & NumberSettings & ChannelSettings,
    'choices'
  > & {
    choices?: Record<string, string | number>;
  };
  /** Type-only marker for the parsed value. */
  readonly __value?: T;
}

export type OptionMap = Record<string, CommandOption>;

type IsRequired<S> = S extends { required: true } ? true : false;
type ChoiceValue<S, Fallback> = S extends { choices: infer C }
  ? C[keyof C]
  : Fallback;

/** Parsed option values: required options are always set, the rest may be `undefined`. */
export type InferOptions<O> = O extends OptionMap
  ? {
      [K in keyof O as O[K]['required'] extends true ? K : never]: OptionValue<
        O[K]
      >;
    } & {
      [K in keyof O as O[K]['required'] extends true ? never : K]?: OptionValue<
        O[K]
      >;
    }
  : {};

type OptionValue<O> = O extends CommandOption<OptionKind, infer T> ? T : never;

function make<K extends OptionKind, T, R extends boolean>(
  kind: K,
  description: string,
  settings: OptionSettings = {},
): CommandOption<K, T, R> {
  return Object.freeze({
    kind,
    description,
    required: Boolean(settings.required) as R,
    settings: settings as CommandOption['settings'],
  });
}

export const option = {
  string: <const S extends StringSettings = {}>(
    description: string,
    settings?: S,
  ) =>
    make<'string', ChoiceValue<S, string>, IsRequired<S>>(
      'string',
      description,
      settings,
    ),
  integer: <const S extends NumberSettings = {}>(
    description: string,
    settings?: S,
  ) =>
    make<'integer', ChoiceValue<S, number>, IsRequired<S>>(
      'integer',
      description,
      settings,
    ),
  number: <const S extends NumberSettings = {}>(
    description: string,
    settings?: S,
  ) =>
    make<'number', ChoiceValue<S, number>, IsRequired<S>>(
      'number',
      description,
      settings,
    ),
  boolean: <const S extends OptionSettings = {}>(
    description: string,
    settings?: S,
  ) =>
    make<'boolean', boolean, IsRequired<S>>('boolean', description, settings),
  user: <const S extends OptionSettings = {}>(
    description: string,
    settings?: S,
  ) => make<'user', UserDto, IsRequired<S>>('user', description, settings),
  /** A user who is a member of the guild. */
  member: <const S extends OptionSettings = {}>(
    description: string,
    settings?: S,
  ) =>
    make<'member', GuildMemberDto, IsRequired<S>>(
      'member',
      description,
      settings,
    ),
  channel: <const S extends ChannelSettings = {}>(
    description: string,
    settings?: S,
  ) =>
    make<'channel', GuildChannelDto, IsRequired<S>>(
      'channel',
      description,
      settings,
    ),
  role: <const S extends OptionSettings = {}>(
    description: string,
    settings?: S,
  ) => make<'role', GuildRoleDto, IsRequired<S>>('role', description, settings),
  /** Text commands take the message's attachments in order. */
  attachment: <const S extends OptionSettings = {}>(
    description: string,
    settings?: S,
  ) =>
    make<'attachment', MessageAttachmentDto, IsRequired<S>>(
      'attachment',
      description,
      settings,
    ),
};

interface Common {
  description: string;
  permissions?: CommandPermissions;
  /** Set `false` to hide from slash commands. Default `true`. */
  slash?: boolean;
  /** Set `false` to ignore as a text command. Default `true`. */
  text?: boolean;
  /** Handles errors from this level and below; return `false` to fall through to the shared handler. */
  onError?: CommandErrorHandler;
  /** Set `false` to turn this off: it is not registered as a slash command and is ignored as a text command. Default `true`. */
  enabled?: boolean;
  /** Runs for this level and below, after `commands.before` and the levels above. */
  before?: BeforeHook;
  /**
   * Seconds between uses, `{ seconds, uses, per }`, or a list of them that
   * must all allow the use (e.g. 3 per 10 s per user and 50 per minute per
   * server). A lower level's cooldown replaces a higher one; levels below
   * share the windows they inherit.
   */
  cooldown?: number | CooldownSettings | Array<number | CooldownSettings>;
  /**
   * Acknowledge before `run`: slash commands show "thinking…" (`'ephemeral'`
   * makes the answer private), text commands show typing. Use it for commands
   * that may take more than 3 seconds to answer.
   */
  defer?: boolean | 'ephemeral';
  /** Your own data (feature flags, an id for your dashboard). Merged downwards; on `ctx.meta`. */
  meta?: Record<string, unknown>;
}

export interface SubcommandConfig<O extends OptionMap = {}> extends Common {
  options?: O;
  run: (ctx: CommandContext<O>) => unknown;
}

export interface GroupConfig extends Common {
  subcommands: Record<string, Subcommand>;
}

interface CommandCommon extends Common {
  name: string;
  /** Extra names for text commands. */
  aliases?: string[];
  /** For your help command; nescord only keeps it. */
  category?: string;
  /** Where the command can be used. Default `['guild']`. */
  contexts?: CommandContextType[];
  nsfw?: boolean;
}

export interface LeafCommandConfig<O extends OptionMap = {}>
  extends CommandCommon, SubcommandConfig<O> {}

export interface ParentCommandConfig extends CommandCommon {
  subcommands: Record<string, Subcommand | Group>;
}

export interface Subcommand<O extends OptionMap = any> extends Readonly<
  SubcommandConfig<O>
> {
  readonly kind: 'subcommand';
}

export interface Group extends Readonly<GroupConfig> {
  readonly kind: 'group';
}

export type Command = Readonly<LeafCommandConfig<any> | ParentCommandConfig> & {
  readonly kind: 'command';
};

/** A slash and text command. Give it `options` and `run`, or `subcommands`. */
export function command<const O extends OptionMap = {}>(
  config: LeafCommandConfig<O>,
): Command;
export function command(config: ParentCommandConfig): Command;
export function command(
  config: LeafCommandConfig<any> | ParentCommandConfig,
): Command {
  return Object.freeze({ ...config, kind: 'command' as const });
}

/** A subcommand; its name is its key in the parent's `subcommands`. */
export function subcommand<const O extends OptionMap = {}>(
  config: SubcommandConfig<O>,
): Subcommand<O> {
  return Object.freeze({ ...config, kind: 'subcommand' as const });
}

/** A subcommand group (`/ticket admin purge`). Groups hold subcommands only. */
export function group(config: GroupConfig): Group {
  return Object.freeze({ ...config, kind: 'group' as const });
}

export function isCommand(value: unknown): value is Command {
  return (value as Command | undefined)?.kind === 'command';
}
