import { PermissionFlagsBits } from 'discord-api-types/v10';
import type { CommandContext } from './context';
import type {
  BeforeHook,
  Command,
  CommandContextType,
  CommandOption,
  Group,
  OptionKind,
  OptionMap,
  PermissionInput,
  PermissionName,
  Subcommand,
  CommandErrorHandler,
  CooldownScope,
  CooldownSettings,
} from './define';

/** One cooldown window and the level that declared it; levels below share it. */
export interface LeafCooldown {
  /** Store key prefix: the declaring level's path and the window's index, e.g. `ticket#0`. */
  key: string;
  seconds: number;
  uses: number;
  /** Sorted; empty means everyone shares the window. */
  per: readonly CooldownScope[];
}

/**
 * A runnable command: a command without subcommands, or one subcommand, with
 * everything inherited from the levels above already merged in. Leaves are
 * frozen; `bot.commands.allLeaves()` lists them (help commands, dashboards).
 */
export interface Leaf {
  /** `['ticket', 'create']` */
  readonly path: readonly string[];
  /** The top-level definition, as written. */
  readonly command: Command;
  /** This leaf's own description (the subcommand's, or the command's). */
  readonly description: string;
  /** The command's `category`. */
  readonly category?: string;
  readonly options: OptionMap;
  /** Permissions of the command, its group and the subcommand together. */
  readonly userPermissions: bigint;
  readonly botPermissions: bigint;
  readonly slash: boolean;
  readonly text: boolean;
  /** Every window that must allow a use; empty when there is no cooldown. */
  readonly cooldowns: readonly LeafCooldown[];
  readonly defer?: boolean | 'ephemeral';
  /** `meta` of every level merged (lower levels win). */
  readonly meta: Readonly<Record<string, unknown>>;
  readonly enabled: boolean;
  /** Outermost first: command, group, subcommand. */
  readonly before: readonly BeforeHook[];
  /** Most specific first: subcommand, group, command. */
  readonly errorHandlers: readonly CommandErrorHandler[];
  readonly run: (ctx: CommandContext<any>) => unknown;
}

type LeafBase = Omit<Leaf, 'options' | 'run' | 'description'>;

const OPTION_TYPES: Record<OptionKind, number> = {
  string: 3,
  integer: 4,
  boolean: 5,
  user: 6,
  member: 6,
  channel: 7,
  role: 8,
  number: 10,
  attachment: 11,
};
const CONTEXT_TYPES: Record<CommandContextType, number> = {
  guild: 0,
  dm: 1,
  privateChannel: 2,
};
const NAME = /^[-_\p{L}\p{N}]{1,32}$/u;
const MAX_GLOBAL = 100;
const MAX_CHILDREN = 25;

export function permissionBits(inputs: PermissionInput[] = []): bigint {
  return inputs.reduce<bigint>((bits, name) => {
    const bit = typeof name === 'bigint' ? name : PermissionFlagsBits[name];

    if (bit === undefined) {
      throw new Error(`Unknown permission "${name}"`);
    }

    return bits | bit;
  }, 0n);
}

export function permissionNames(bits: bigint): PermissionName[] {
  return (Object.keys(PermissionFlagsBits) as PermissionName[]).filter(
    (name) => (bits & PermissionFlagsBits[name]) !== 0n,
  );
}

/** Validates definitions and indexes them for slash and text routing. */
export class CommandRegistry {
  readonly commands: Command[];
  private readonly leaves = new Map<string, Leaf>();
  private readonly textNames = new Map<string, Command>();

  constructor(commands: Command[]) {
    this.commands = commands;
    const names = new Set<string>();

    for (const command of commands) {
      const where = `command "${command.name}"`;

      checkName(command.name, where);
      checkDescription(command.description, where);

      if (names.has(command.name)) {
        throw new Error(`Two commands are named "${command.name}"`);
      }

      names.add(command.name);
      this.index(command);
    }

    const slash = commands.filter((c) => this.toDiscord(c)).length;

    if (slash > MAX_GLOBAL) {
      throw new Error(
        `${slash} slash commands; Discord allows ${MAX_GLOBAL}. Set slash: false on some.`,
      );
    }
  }

  get size(): number {
    return this.commands.length;
  }

  leaf(path: string[]): Leaf | undefined {
    return this.leaves.get(path.join(' '));
  }

  allLeaves(): Leaf[] {
    return [...this.leaves.values()];
  }

  /** Looks up a command by its name. */
  byName(name: string): Command | undefined {
    return this.commands.find((c) => c.name === name);
  }

  /** Looks up a text command by name or alias. */
  byTextName(name: string): Command | undefined {
    return this.textNames.get(name.toLowerCase());
  }

  /** Discord's JSON for every command that has slash enabled. */
  slashCommands(): unknown[] {
    return this.commands
      .map((c) => this.toDiscord(c))
      .filter((c): c is object => Boolean(c));
  }

  private index(command: Command): void {
    const base: LeafBase = {
      path: [command.name],
      command,
      userPermissions: permissionBits(command.permissions?.user),
      botPermissions: permissionBits(command.permissions?.bot),
      slash: command.slash !== false,
      text: command.text !== false,
      errorHandlers: command.onError ? [command.onError] : [],
      before: command.before ? [command.before] : [],
      cooldowns: cooldownsOf(command, command.name) ?? [],
      defer: command.defer,
      meta: { ...command.meta },
      enabled: command.enabled !== false,
      category: command.category,
    };
    const subcommands = 'subcommands' in command ? command.subcommands : null;

    if (!subcommands) {
      const def = command as unknown as Pick<
        Subcommand,
        'options' | 'run' | 'description'
      >;

      if (typeof def.run !== 'function') {
        throw new Error(`command "${command.name}" needs run() or subcommands`);
      }

      this.addLeaf(base, def);
    } else {
      if ('run' in command || 'options' in command) {
        throw new Error(
          `command "${command.name}" has subcommands, so it can't have run() or options`,
        );
      }

      checkChildren(subcommands, `command "${command.name}"`);

      for (const [name, child] of Object.entries(subcommands)) {
        const inherited = merge(base, child, [command.name, name]);

        if (child.kind === 'group') {
          checkChildren(
            child.subcommands,
            `group "${inherited.path.join(' ')}"`,
          );

          for (const [subName, sub] of Object.entries(child.subcommands)) {
            if (sub.kind !== 'subcommand') {
              throw new Error(
                `group "${inherited.path.join(' ')}" can only hold subcommands`,
              );
            }

            this.addLeaf(
              merge(inherited, sub, [...inherited.path, subName]),
              sub,
            );
          }
        } else if (child.kind === 'subcommand') {
          this.addLeaf(inherited, child);
        } else {
          throw new Error(
            `"${command.name} ${name}" must be a subcommand() or group()`,
          );
        }
      }
    }

    if (base.text && base.enabled) {
      for (const name of [command.name, ...(command.aliases ?? [])]) {
        const key = name.toLowerCase();
        const taken = this.textNames.get(key);

        if (taken) {
          throw new Error(
            `Text name "${name}" is used by "${taken.name}" and "${command.name}"`,
          );
        }

        this.textNames.set(key, command);
      }
    }
  }

  private addLeaf(
    leaf: LeafBase,
    def: Pick<Subcommand, 'options' | 'run' | 'description'>,
  ): void {
    const where = `"${leaf.path.join(' ')}"`;

    if (typeof def.run !== 'function') {
      throw new Error(`${where} needs run()`);
    }

    const options = def.options ?? {};

    checkOptions(options, where);

    if (!leaf.enabled) {
      return;
    }

    this.leaves.set(
      leaf.path.join(' '),
      Object.freeze({
        ...leaf,
        path: Object.freeze([...leaf.path]),
        description: def.description,
        options: Object.freeze({ ...options }),
        meta: Object.freeze({ ...leaf.meta }),
        cooldowns: Object.freeze(leaf.cooldowns),
        before: Object.freeze([...leaf.before]),
        errorHandlers: Object.freeze([...leaf.errorHandlers]),
        run: def.run,
      }),
    );
  }

  private toDiscord(command: Command): object | null {
    if (command.slash === false || command.enabled === false) {
      return null;
    }

    const body: Record<string, unknown> = {
      type: 1,
      name: command.name,
      description: command.description,
      default_member_permissions: command.permissions?.user?.length
        ? permissionBits(command.permissions.user).toString()
        : null,
      contexts: (command.contexts ?? ['guild']).map((c) => CONTEXT_TYPES[c]),
      nsfw: Boolean(command.nsfw),
    };

    if (!('subcommands' in command)) {
      body.options = optionsJson(command.options ?? {});

      return body;
    }

    const children = Object.entries(command.subcommands)
      .filter(([, child]) => child.slash !== false && child.enabled !== false)
      .map(([name, child]) =>
        child.kind === 'group'
          ? {
              type: 2,
              name,
              description: child.description,
              options: Object.entries(child.subcommands)
                .filter(
                  ([, sub]) => sub.slash !== false && sub.enabled !== false,
                )
                .map(([subName, sub]) => subcommandJson(subName, sub)),
            }
          : subcommandJson(name, child),
      )
      .filter((child) => child.type === 1 || child.options.length);

    if (!children.length) {
      return null;
    }

    body.options = children;

    return body;
  }
}

function subcommandJson(name: string, sub: Subcommand) {
  return {
    type: 1,
    name,
    description: sub.description,
    options: optionsJson(sub.options ?? {}),
  };
}

function optionsJson(options: OptionMap) {
  return Object.entries(options).map(([name, o]) => {
    const s = o.settings;
    const json: Record<string, unknown> = {
      type: OPTION_TYPES[o.kind],
      name,
      description: o.description,
      required: o.required,
    };

    if (s.choices) {
      json.choices = Object.entries(s.choices).map(([label, value]) => ({
        name: label,
        value,
      }));
    }

    if (s.min !== undefined) {
      json.min_value = s.min;
    }

    if (s.max !== undefined) {
      json.max_value = s.max;
    }

    if (s.minLength !== undefined) {
      json.min_length = s.minLength;
    }

    if (s.maxLength !== undefined) {
      json.max_length = s.maxLength;
    }

    if (s.types) {
      json.channel_types = s.types;
    }

    return json;
  });
}

function merge(
  parent: LeafBase,
  child: Subcommand | Group,
  path: string[],
): LeafBase {
  const where = `"${path.join(' ')}"`;

  checkName(path[path.length - 1], where);
  checkDescription(child.description, where);

  return {
    path,
    command: parent.command,
    userPermissions:
      parent.userPermissions | permissionBits(child.permissions?.user),
    botPermissions:
      parent.botPermissions | permissionBits(child.permissions?.bot),
    slash: parent.slash && child.slash !== false,
    text: parent.text && child.text !== false,
    errorHandlers: child.onError
      ? [child.onError, ...parent.errorHandlers]
      : parent.errorHandlers,
    before: child.before ? [...parent.before, child.before] : parent.before,
    cooldowns: cooldownsOf(child, path.join(' ')) ?? parent.cooldowns,
    defer: child.defer ?? parent.defer,
    meta: { ...parent.meta, ...child.meta },
    enabled: parent.enabled && child.enabled !== false,
    category: parent.category,
  };
}

const COOLDOWN_SCOPES = new Set<string>(['user', 'channel', 'guild']);

function cooldownsOf(
  level: Pick<Subcommand, 'cooldown'>,
  path: string,
): LeafCooldown[] | undefined {
  if (level.cooldown === undefined) {
    return undefined;
  }

  const list = [level.cooldown].flat();

  if (!list.length) {
    throw new Error(`"${path}": cooldown needs at least one window`);
  }

  return list.map((entry, index) => {
    const settings: CooldownSettings =
      typeof entry === 'number' ? { seconds: entry } : entry;
    const { seconds, uses = 1, per = ['guild', 'user'] } = settings;
    const scopes = per === 'global' ? [] : [per].flat();

    if (!(seconds > 0) || !Number.isFinite(seconds)) {
      throw new Error(`"${path}": cooldown seconds must be above 0`);
    }

    if (!Number.isInteger(uses) || uses < 1) {
      throw new Error(
        `"${path}": cooldown uses must be a whole number above 0`,
      );
    }

    if (!scopes.every((scope) => COOLDOWN_SCOPES.has(scope))) {
      throw new Error(
        `"${path}": cooldown per must be 'global' or user, channel and guild`,
      );
    }

    return Object.freeze({
      key: `${path}#${index}`,
      seconds,
      uses,
      per: Object.freeze([...new Set(scopes)].sort()),
    });
  });
}

function checkName(name: string, where: string): void {
  if (!NAME.test(name) || name !== name.toLowerCase()) {
    throw new Error(
      `${where}: name "${name}" must be 1-32 lowercase letters, numbers, - or _`,
    );
  }
}

function checkDescription(description: string, where: string): void {
  if (!description || description.length > 100) {
    throw new Error(`${where}: description must be 1-100 characters`);
  }
}

function checkChildren(children: object, where: string): void {
  const count = Object.keys(children).length;

  if (!count || count > MAX_CHILDREN) {
    throw new Error(`${where} needs 1-${MAX_CHILDREN} subcommands`);
  }
}

function checkOptions(options: OptionMap, where: string): void {
  const entries = Object.entries(options) as [string, CommandOption][];
  let optionalSeen = false;

  if (entries.length > MAX_CHILDREN) {
    throw new Error(`${where} has more than ${MAX_CHILDREN} options`);
  }

  for (const [name, o] of entries) {
    checkName(name, `${where} option`);
    checkDescription(o.description, `${where} option "${name}"`);

    if (o.required && optionalSeen) {
      throw new Error(
        `${where}: required option "${name}" must come before optional ones`,
      );
    }

    optionalSeen ||= !o.required;

    const choices = Object.keys(o.settings.choices ?? {}).length;

    if (choices > MAX_CHILDREN) {
      throw new Error(`${where} option "${name}" has more than 25 choices`);
    }
  }
}

/** A stable, comparable form of a command, so a sync only writes when something changed. */
export function normalizeCommand(c: any): unknown {
  return {
    name: c.name,
    description: c.description,
    type: c.type ?? 1,
    nsfw: Boolean(c.nsfw),
    default_member_permissions: c.default_member_permissions ?? null,
    contexts: c.contexts ? [...c.contexts].sort() : null,
    options: (c.options ?? []).map(normalizeOption),
  };
}

function normalizeOption(o: any): unknown {
  const isParent = o.type === 1 || o.type === 2;

  return {
    type: o.type,
    name: o.name,
    description: o.description,
    required: isParent ? false : Boolean(o.required),
    choices:
      o.choices?.map((c: any) => ({ name: c.name, value: c.value })) ?? null,
    min_value: o.min_value ?? null,
    max_value: o.max_value ?? null,
    min_length: o.min_length ?? null,
    max_length: o.max_length ?? null,
    channel_types: o.channel_types ? [...o.channel_types].sort() : null,
    options: isParent ? (o.options ?? []).map(normalizeOption) : null,
  };
}
