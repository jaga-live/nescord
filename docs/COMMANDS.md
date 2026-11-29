# Commands

One definition is both a slash command (`/ban`) and a text command (`!ban`). Put each command in a file, point `createBot` at the folder, and nescord loads, validates, routes and (when you ask) registers them.

## Folder layout

```
src/commands/
  ban.ts            /ban
  ticket/
    index.ts        /ticket, imports its subcommands
    create.ts       /ticket create
    close.ts        /ticket close
  _shared.ts        skipped: names starting with _ or . are helpers
```

- Every file directly in the folder, and every `<folder>/index.*`, is one command and must `export default command(...)` (or `module.exports = command(...)`).
- Other files inside subfolders are not loaded on their own; the folder's `index` imports them.
- `.js`, `.cjs`, `.mjs`, `.ts`, `.cts`, `.mts` load; `.d.ts` and `*.test.*` / `*.spec.*` are skipped. In compiled TypeScript, point at the output folder (`lib/commands`); with `tsx` you can point at `src`.
- The path must be absolute. Duplicate names, clashing text aliases, a file without a command export, or a definition Discord would reject all fail at startup with the file or command name.

```ts
import path from 'node:path';
import { createBot } from '@nescord/core';

const bot = createBot({
  token: process.env.DISCORD_BOT_TOKEN!,
  commands: {
    path: path.join(__dirname, 'commands'), // ESM: import.meta.dirname; also accepts an array
    text: { prefix: ['!', '.'] }, // one string, several, or (message) => prefixes (can be async); @Bot mentions work by default
    onError: (err, ctx) => ctx.followUp({ content: 'Something broke', ephemeral: true }),
  },
});

await bot.start(); // commands load here
```

`commands.list: [ban, ticket]` passes definitions directly, as well as or instead of `path` (use it in single-file bundles).

## A command

```ts
// src/commands/ban.ts
import { command, option } from '@nescord/core';

export default command({
  name: 'ban',
  description: 'Ban a member',
  aliases: ['b'], // text only
  contexts: ['guild'], // default; also 'dm', 'privateChannel'
  permissions: { user: ['BanMembers'], bot: ['BanMembers'] },
  options: {
    user: option.user('Who to ban', { required: true }),
    days: option.integer('Delete messages from the last N days', { min: 0, max: 7 }),
    reason: option.string('Why', { maxLength: 200 }),
  },
  async run(ctx) {
    // ctx.options is typed: { user: UserDto; days?: number; reason?: string }
    const { user, days = 0, reason } = ctx.options;

    await ctx.bot.members.ban(ctx.guildId, user.id, { reason, deleteMessageSeconds: days * 86_400 });
    await ctx.reply(`Banned **${user.username}**`);
  },
});
// /ban user:@spammer reason:links      !ban @spammer 1 posting links
```

## Subcommands and groups

```ts
// src/commands/ticket/create.ts
import { option, subcommand, type CommandContext } from '@nescord/core';

const options = {
  topic: option.string('What do you need help with?', { required: true }),
  priority: option.string('How urgent', { choices: { Low: 'low', High: 'high' } }),
};

export default subcommand({ description: 'Open a support ticket', options, run: open });

// Handlers outside the definition stay typed through CommandContext<typeof options>.
async function open(ctx: CommandContext<typeof options>) {
  // ctx.options: { topic: string; priority?: 'low' | 'high' }
  await ctx.reply({ content: `Opened: ${ctx.options.topic}`, ephemeral: true });
}
```

```ts
// src/commands/ticket/index.ts
import { command, group, subcommand } from '@nescord/core';
import create from './create';
import close from './close';

export default command({
  name: 'ticket',
  description: 'Support tickets',
  subcommands: {
    create,
    close,
    admin: group({
      description: 'Staff only',
      permissions: { user: ['ManageChannels'] }, // applies to everything below
      subcommands: {
        purge: subcommand({ description: 'Delete old tickets', text: false, run: (ctx) => ctx.reply('done') }),
      },
    }),
  },
});
// /ticket create topic:… priority:High    !ticket create "billing help" high
// /ticket admin purge                     (slash only)
```

A subcommand's name is its key. A command has either `options` + `run` or `subcommands`; a group holds subcommands only.

## Options

| Factory | Value | Text input |
|---|---|---|
| `option.string(desc, { required, minLength, maxLength, choices })` | `string` (or the choice values) | a word or `"quoted text"`; the last string option takes the rest of the line; choices match value or label |
| `option.integer` / `option.number` (`min`, `max`, `choices`) | `number` | `42`, `-1.5` |
| `option.boolean` | `boolean` | yes/no, true/false, on/off, 1/0 |
| `option.user` | `UserDto` | `@user`, id, or a member's exact name |
| `option.member` | `GuildMemberDto` | `@user`, id, or exact username, display name or nickname; must be in the guild |
| `option.channel(desc, { types })` | `GuildChannelDto` | `#channel` or id, same guild |
| `option.role` | `GuildRoleDto` | `@role` or id |
| `option.attachment` | `MessageAttachmentDto` | the message's attachments, in order |

Required options come before optional ones. Bad text input answers with the error and a usage line built from the definition (`ticket create <topic> [priority]`); `!ticket` alone lists its subcommands.

## Context

Answers:

- `ctx.reply(body)` answers the command; later calls send follow-ups. Text commands reply to the user's message.
- `ctx.send(body)`: for text commands, a plain message in the channel instead of a reply; for slash, the same as `reply`.
- `ctx.editReply(body)` changes the first answer, `ctx.deleteReply()` removes it, `ctx.followUp(body)` adds another.
- `ctx.defer({ ephemeral })` shows "thinking…" for slash and typing for text. Or set `defer: true | 'ephemeral'` on a command, subcommand or `commands.defer` and nescord does it before `run`.
- `ctx.showModal(modal)` opens a modal (slash only, as the first answer). The submit arrives as an `interactionCreate` event; answer it with `bot.respond(interaction, { type: 4, data })`.
- `run` may also return a string or message body instead of calling `reply`: `run: () => 'pong'`. It is sent only when nothing answered yet, and a sent message you return (it has an `id`) is not sent again.

Bodies are a string or a message body plus `ephemeral` (slash only; text commands reply normally). Mentions are blocked unless you set `allowed_mentions`.

Also: `ctx.source` (`'slash' | 'text'`), `ctx.name`, `ctx.path`, `ctx.prefix` (what the user typed: `'!'`, `''`, the mention, or `'/'`), `ctx.command`, `ctx.category`, `ctx.meta` (see Metadata), `ctx.options`, `ctx.guildId`, `ctx.channelId`, `ctx.user`, `ctx.member`, `ctx.bot`, `ctx.replied`, `ctx.shardId`, `ctx.shardCount`, and the raw `ctx.interaction` or `ctx.message`.

## Slash or text only

`slash: false` or `text: false` on a command, group or subcommand. A text call to a slash-only subcommand answers "Use `/ticket admin purge` instead".

## Turning commands off

`enabled: false` on a command, group or subcommand removes it: it is not registered as a slash command and text calls treat it as unknown. Use it for features behind a flag (`enabled: Boolean(process.env.MUSIC_KEY)`). To turn a command off for one server, use a `before` hook instead.

## Permissions

- `permissions.user` on the command becomes Discord's `default_member_permissions`, so members without it don't see the command.
- Every level is also checked when the command runs, and levels add up (command + group + subcommand). Slash commands use the permissions Discord sends with the interaction; text commands compute them from the guild owner, roles and channel overwrites.
- `permissions.bot` is checked in the channel before `run`.
- Permissions are names (`'BanMembers'`) or flags (`PermissionFlagsBits.BanMembers`). `PermissionFlagsBits`, `ChannelType` and `GatewayIntentBits` are re-exported from `discord-api-types`, so autocomplete and values always match Discord's.

## Checks inside a command

Commands decide what to do; nescord gives you yes/no checks. They read the cache first and call Discord only on a miss.

```ts
const { user } = ctx.options;

// One message for every case:
if (!(await ctx.canModerate(user))) return ctx.reply({ content: "You can't ban them.", ephemeral: true });

// Or a message per case, with the single checks canModerate is made of:
if (await ctx.isGuildOwner(user)) return ctx.reply("The owner can't be banned.");
if (!(await ctx.outranks(user))) return ctx.reply('Their role is above or equal to yours.');
if (!(await ctx.botOutranks(user))) return ctx.reply('Their role is above or equal to mine.');
```

| On `ctx` | True when |
|---|---|
| `hasPermission(perms, channelId?)` | the user has all of them, in this channel unless another is given |
| `botHasPermission(perms, channelId?)` | the bot has all of them |
| `isGuildOwner(target?)` | `target` (default: the user) owns the server |
| `outranks(target)` | the user's highest role is above `target`'s |
| `botOutranks(target)` | the bot's highest role is above `target`'s |
| `outranksRole(role)` | `role` is below the user's highest role |
| `botOutranksRole(role)` | `role` is below the bot's highest role |
| `canModerate(target)` | `target` is not the user, the owner or the bot, and `outranks` and `botOutranks` both hold |
| `canManageRole(role)` | the role exists, isn't `@everyone` or managed (`role.managed`), and `outranksRole` and `botOutranksRole` both hold |

Targets are a user, member, role or id. In DMs every server check is false. Roles compare the way Discord does: by position, and on a tie the older role is higher. The owner outranks everyone; users who aren't members count as having no roles. Slash commands read permissions from the interaction (no lookups); text commands compute them from the cache.

Outside commands, `Checks` has the same as static functions taking `(bot, guildId, ...)`: `isGuildOwner`, `highestRole` (owner is `Infinity`), `outranks(actor, target)`, `botOutranks(target)`, `outranksRole(actor, role)`, `botOutranksRole(role)`, `hasPermission(user, perms, channelId?)`, `canModerate(actor, target)` and `canManageRole(actor, role)`.

## Before and after hooks

`before` runs once the command is found, before permission checks, options and the cooldown, so it can silence a command entirely. It stops the command when it returns `false` or when it answered the user; anything else lets it run. `commands.before` runs first, then the command's, the group's and the subcommand's:

```ts
createBot({
  commands: {
    before: async (ctx) => {
      if (await isIgnoredChannel(ctx.channelId)) return false; // silent
      if (ctx.meta.premium && !(await isPremium(ctx.guildId))) {
        return ctx.reply({ content: 'This is a premium command.', ephemeral: true }); // answered: stops
      }
    },
    after: (ctx, { ms, error }) => metrics.record(ctx.name, ms, error),
  },
});

export default command({
  name: 'admin',
  description: 'Owner tools',
  before: (ctx) => ctx.user.id === OWNER_ID || ctx.reply('Owner only'), // every subcommand
  subcommands: { /* ... */ },
});
```

Hooks get the context without `options` (they are read afterwards). `after` runs once `run` finished or failed, with `ms` (time spent in `run`, rounded) and the `error`, if any. The timing is one clock read before and one after `run`, and only happens when `after` is set. Commands stopped before `run` (hooks, permissions, options, cooldown) don't reach `after`.

## Metadata

Everything you put on a definition stays readable at run time, so hooks, help commands and dashboards can rely on it:

- `ctx.command` is the top-level definition as you wrote it (`name`, `description`, `aliases`, `category`, `permissions`, ...).
- `ctx.name` (`'ticket create'`), `ctx.path` (`['ticket', 'create']`), `ctx.category`, and `ctx.meta`: `meta` of the command, group and subcommand merged, lower levels winning.
- `bot.commands.allLeaves()` (and `bot.commands.leaf(path)`) lists every runnable command with `path`, `description` (the subcommand's own), `category`, `meta`, `options`, `slash`, `text`, `userPermissions`, `botPermissions` (bigints, all levels added up), `cooldowns` and `defer`.

Leaves and `meta` are frozen: they are shared by every run, so they can't be changed by accident.

## Cooldowns

```ts
cooldown: 5,                                      // one use per 5 s, for each user in each server
cooldown: { seconds: 60, uses: 3 },               // three per minute
cooldown: { seconds: 30, per: 'guild' },          // the whole server shares one window
cooldown: { seconds: 10, per: ['channel', 'user'] }, // each user in each channel
cooldown: [                                       // all must allow the use
  { seconds: 10, uses: 3 },                       //   3 per 10 s per user
  { seconds: 60, uses: 50, per: 'guild' },        //   and 50 per minute per server
],
```

`per` combines `'user'`, `'channel'` and `'guild'` (default `['guild', 'user']`); `'user'` alone is one window for a user across every server, `'global'` one for everyone. In DMs the DM channel stands in for the server. With several windows, a use refused by one is taken back from the others, so it counts nowhere.

A cooldown on a command is shared by its subcommands; a subcommand with its own gets its own. Uses are counted in `commands.store`, which defaults to `cache.store` (keys under `command`), else memory. Workers always share it: they refuse to start with a memory store when any command has a cooldown, and the cache itself must be Redis or MongoDB on workers anyway. Counting is one atomic step on stores that implement `increment` (memory, Redis, MongoDB); other stores read then write. Several `all` processes (one per shard range) with the memory store only agree on windows tied to a server or channel, and nescord logs a warning otherwise. Exemptions or tiered limits are your own code in a `before` hook.

## Prefixes

`commands.text.prefix` takes a string, a list, or a function of the message (sync or async), so prefixes can depend on the server, the channel or the member:

```ts
text: {
  prefix: async (message) => {
    const settings = await db.settings(message.guildId);
    // Moderators may skip the prefix.
    return settings.noPrefixForMods && isMod(message.member) ? [settings.prefix, ''] : settings.prefix;
  },
},
```

`''` accepts commands with no prefix, so ordinary messages that start with a command name run it (keep it for servers that turned it on). When several match, the longest wins. A bot mention is matched too unless `mention: false`; `ctx.prefix` is then `'<@id> '`, so help text built from it reads "@Bot ping". nescord doesn't store prefixes. DMs have no guild id.

## Unknown text commands and custom answers

`commands.text.onUnknown(message, { prefix, name, args })` runs when a prefix matched but no command has that name: custom replies, keyword triggers, "did you mean". With an empty prefix every message reaches it, so check `prefix` there.

Every answer nescord gives on its own can be replaced through `commands.messages`. Each one gets the context and details, and returns a message, or `null` to stay silent:

```ts
messages: {
  // !ticket purge, when ticket has no purge
  unknownSubcommand: (ctx, { given, usages }) =>
    `\`${given}\` isn't a ${ctx.name} command. Try:\n${usages.map((u) => `\`${ctx.prefix}${u}\``).join('\n')}`,
  missingPermissions: (ctx, { who, missing }) => ({ content: `${who === 'user' ? 'You' : 'I'} need ${missing.join(', ')}`, ephemeral: true }),
  cooldown: (ctx, { retryAfter }) => ({ content: `Try again in ${Math.ceil(retryAfter / 1000)}s`, ephemeral: true }),
},
```

| Key | When |
|---|---|
| `unknownSubcommand` | text: no subcommand given, or one that doesn't exist |
| `slashOnly` | text: the subcommand is `text: false` |
| `invalidOption` | an option is missing or not valid (text also gets `usage`) |
| `missingPermissions` | the user or the bot lacks permissions (`missing` has names like `'BanMembers'`) |
| `cooldown` | on cooldown (`retryAfter` in ms) |
| `unknownCommand` | slash: Discord sent a command the bot no longer has |
| `error` | a command threw and no `onError` answered |

`DEFAULT_MESSAGES` holds the built-in ones.

## Registering slash commands

Off by default. Turn it on per deployment with an env variable (it overrides `commands.sync`):

```bash
NESCORD_COMMANDS_SYNC=guild:123456789012345678   # one or more guilds, comma separated; instant, for development
NESCORD_COMMANDS_SYNC=global                     # production
NESCORD_COMMANDS_SYNC=off                        # default
```

- **Only one process syncs:** the one running shard 0, in role `all` or `gateway`. Workers, the `rest` role and replicas running other shards never do, so N pods never register twice.
- **Writes only on change:** it reads Discord's current list, compares, and sends one bulk overwrite only when something was added, removed or changed. Restarts are no-ops. Commands you deleted from the folder are removed from Discord.
- A failed sync is logged and the bot keeps running.
- `await bot.syncCommands('global')` does the same from a deploy script.

## HTTP interactions

Discord can post interactions to a URL instead of sending them over the gateway (the portal's Interactions Endpoint URL). Turn it on with `interactions: {}` and the `DISCORD_PUBLIC_KEY` env variable (or `interactions.publicKey`). The `all` role serves `POST /interactions` on `interactions.port` (default 3000); workers serve it next to `/events`, so your load balancer can send Discord straight to them. Discord's signature is checked on every request.

Interactions then reach the same `interactionCreate` handlers and commands. The first answer goes back in the HTTP response; if nothing answers within `deferAfter` (2.5 s; must stay under 3 s), nescord acknowledges it so Discord doesn't fail it, and `ctx.reply` edits the original response instead. Outside commands, answer with `bot.respond(interaction, body)`, which works over both. HTTP interactions report shard 0.

## Running

Commands run on workers (or the monolith) after the cache update for that event. Order: `before` hooks, permissions, options, cooldown, `defer`, `run`, `after`. A slow command doesn't delay other events. A command that throws is logged and answered with "Something went wrong." unless you set `onError`. Slash commands Discord still knows but the bot doesn't are answered "This command is no longer available."

## Handling errors

Errors are handled from the most specific level outwards: the subcommand's `onError`, its group's, the command's, then `commands.onError` in `createBot`, then the default reply. A handler that returns `false` passes the error on, so a command can answer the cases it knows and leave the rest to the shared handler:

```ts
export default subcommand({
  description: 'Ban a member',
  onError: (err, ctx) =>
    err instanceof DiscordAPIError && err.code === 50013
      ? ctx.followUp({ content: 'Their top role is above mine.', ephemeral: true })
      : false, // everything else: the shared handler
  run: async (ctx) => { /* ... */ },
});
```

A handler that returns anything else (including nothing) counts as handled. If a handler itself throws, that is logged and nothing further runs.

## Not yet

A router for buttons, selects and modals, collectors and paginators (next), autocomplete, user/message context-menu commands, localization, decorators (`@Command`, `@SubCommand({ permissions })`).
