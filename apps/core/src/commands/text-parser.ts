import type { GuildMemberDto, GuildMessageDto } from '@nescord/ws';
import type { Bot } from '../bot';
import type { CommandOption, OptionMap } from './define';

interface Token {
  value: string;
  start: number;
}

/** Splits on whitespace; "double" or 'single' quotes keep spaces together. */
export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];

  for (const m of input.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
    tokens.push({ value: m[1] ?? m[2] ?? m[3], start: m.index ?? 0 });
  }

  return tokens;
}

const ID = '(\\d{17,20})';
const MENTION = {
  user: new RegExp(`^(?:<@!?${ID}>|${ID})$`),
  channel: new RegExp(`^(?:<#${ID}>|${ID})$`),
  role: new RegExp(`^(?:<@&${ID}>|${ID})$`),
};
const TRUE = new Set(['true', 'yes', 'y', 'on', '1']);
const FALSE = new Set(['false', 'no', 'n', 'off', '0']);

export type ParseResult =
  { ok: true; values: Record<string, unknown> } | { ok: false; error: string };

/**
 * Reads options in declared order. A string option with nothing after it but
 * attachments takes the rest of the text. Attachment options take the
 * message's attachments in order.
 */
export async function parseTextOptions(
  bot: Bot,
  message: GuildMessageDto,
  options: OptionMap,
  input: string,
): Promise<ParseResult> {
  const tokens = tokenize(input);
  const entries = Object.entries(options);
  const values: Record<string, unknown> = {};
  let next = 0;
  let attachment = 0;

  for (const [index, [name, o]] of entries.entries()) {
    if (o.kind === 'attachment') {
      const file = message.attachments[attachment++];

      if (file) {
        values[name] = file;
      } else if (o.required) {
        return { ok: false, error: `Attach a file for \`${name}\`.` };
      }

      continue;
    }

    if (next >= tokens.length) {
      if (o.required) {
        return { ok: false, error: `Missing \`${name}\`.` };
      }

      continue;
    }

    const greedy =
      o.kind === 'string' &&
      entries
        .slice(index + 1)
        .every(([, later]) => later.kind === 'attachment');
    const raw = greedy ? restOf(input, tokens, next) : tokens[next].value;

    next = greedy ? tokens.length : next + 1;

    const value = await convert(bot, message, o, raw);

    if (typeof value === 'object' && value && 'error' in value) {
      return { ok: false, error: `\`${name}\`: ${value.error}` };
    }

    values[name] = value;
  }

  return { ok: true, values };
}

function restOf(input: string, tokens: Token[], from: number): string {
  // A single quoted token keeps its text without the quotes.
  if (from === tokens.length - 1) {
    return tokens[from].value;
  }

  return input.slice(tokens[from].start).trim();
}

async function convert(
  bot: Bot,
  message: GuildMessageDto,
  o: CommandOption,
  raw: string,
): Promise<unknown> {
  const s = o.settings;

  switch (o.kind) {
    case 'string': {
      if (s.choices) {
        const hit = Object.entries(s.choices).find(
          ([label, value]) =>
            String(value).toLowerCase() === raw.toLowerCase() ||
            label.toLowerCase() === raw.toLowerCase(),
        );

        return hit
          ? hit[1]
          : { error: `pick one of ${Object.keys(s.choices).join(', ')}` };
      }

      if (s.minLength !== undefined && raw.length < s.minLength) {
        return { error: `at least ${s.minLength} characters` };
      }

      if (s.maxLength !== undefined && raw.length > s.maxLength) {
        return { error: `at most ${s.maxLength} characters` };
      }

      return raw;
    }

    case 'integer':
    case 'number': {
      const n = Number(raw);

      if (
        !Number.isFinite(n) ||
        (o.kind === 'integer' && !/^-?\d+$/.test(raw))
      ) {
        return {
          error: `must be ${o.kind === 'integer' ? 'a whole number' : 'a number'}`,
        };
      }

      if (s.choices && !Object.values(s.choices).includes(n)) {
        return { error: `pick one of ${Object.values(s.choices).join(', ')}` };
      }

      if (s.min !== undefined && n < s.min) {
        return { error: `at least ${s.min}` };
      }

      if (s.max !== undefined && n > s.max) {
        return { error: `at most ${s.max}` };
      }

      return n;
    }

    case 'boolean': {
      const v = raw.toLowerCase();

      return TRUE.has(v) ? true : FALSE.has(v) ? false : { error: 'yes or no' };
    }

    case 'user':
    case 'member': {
      const id = matchId(MENTION.user, raw);

      if (!id) {
        const member = await memberByName(bot, message.guildId, raw);

        return (
          (member && (o.kind === 'user' ? member.user : member)) || {
            error: `no ${o.kind} "${raw}"`,
          }
        );
      }

      const found =
        o.kind === 'user'
          ? await bot.users.get(id)
          : message.guildId
            ? await bot.members.get(message.guildId, id)
            : null;

      return found || { error: `no ${o.kind} "${raw}"` };
    }

    case 'channel': {
      const id = matchId(MENTION.channel, raw);
      const found = id && (await bot.channels.get(id));

      if (!found || found.guildId !== message.guildId) {
        return { error: `no channel "${raw}"` };
      }

      if (s.types && !s.types.includes(found.type)) {
        return { error: 'wrong channel type' };
      }

      return found;
    }

    case 'role': {
      const id = matchId(MENTION.role, raw);
      const found =
        id && message.guildId && (await bot.roles.get(message.guildId, id));

      return found || { error: `no role "${raw}"` };
    }
  }

  return { error: 'unsupported option' };
}

/** A member whose username, display name or nickname is exactly `name` (any case). */
async function memberByName(
  bot: Bot,
  guildId: string | null | undefined,
  name: string,
): Promise<GuildMemberDto | undefined> {
  if (!guildId || name.length > 32) {
    return undefined;
  }

  const wanted = name.toLowerCase();
  // A failed search (missing access, outage) reads as "not found".
  const found = await bot.members
    .search(guildId, name, 5)
    .catch(() => [] as GuildMemberDto[]);

  return found.find((m) =>
    [m.user?.username, m.user?.globalName, m.nick].some(
      (n) => n?.toLowerCase() === wanted,
    ),
  );
}

function matchId(pattern: RegExp, raw: string): string | undefined {
  const m = raw.match(pattern);

  return m ? (m[1] ?? m[2]) : undefined;
}

/** `ticket create <topic> [priority]` */
export function usage(path: readonly string[], options: OptionMap): string {
  const parts = Object.entries(options).map(([name, o]) => {
    const label = o.kind === 'attachment' ? `${name}: file` : name;

    return o.required ? `<${label}>` : `[${label}]`;
  });

  return [...path, ...parts].join(' ');
}
