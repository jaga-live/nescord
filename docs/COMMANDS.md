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
    text: { prefix: ['!', '.'] }, // one string, several, or (guildId) => prefixes (can be async); @Bot mentions work by default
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
| `option.user` | `UserDto` | `@user` or id |
| `option.member` | `GuildMemberDto` | `@user` or id, must be in the guild |
| `option.channel(desc, { types })` | `GuildChannelDto` | `#channel` or id, same guild |
| `option.role` | `GuildRoleDto` | `@role` or id |
| `option.attachment` | `MessageAttachmentDto` | the message's attachments, in order |

Required options come before optional ones. Bad text input answers with the error and a usage line built from the definition (`ticket create <topic> [priority]`); `!ticket` alone lists its subcommands.

## Context

`ctx.reply(body)` answers (later calls send follow-ups), `ctx.defer({ ephemeral })` shows "thinking…" for slash and typing for text, `ctx.followUp(body)`. Bodies are a string or a message body plus `ephemeral` (slash only). Mentions are blocked unless you set `allowed_mentions`.

Also: `ctx.source` (`'slash' | 'text'`), `ctx.name` (`'ticket create'`), `ctx.options`, `ctx.guildId`, `ctx.channelId`, `ctx.user`, `ctx.member`, `ctx.bot`, `ctx.replied`, and the raw `ctx.interaction` or `ctx.message`.

## Slash or text only

`slash: false` or `text: false` on a command, group or subcommand. A text call to a slash-only subcommand answers "Use `/ticket admin purge` instead".

## Permissions

- `permissions.user` on the command becomes Discord's `default_member_permissions`, so members without it don't see the command.
- Every level is also checked when the command runs, and levels add up (command + group + subcommand). Slash commands use the permissions Discord sends with the interaction; text commands compute them from the guild owner, roles and channel overwrites.
- `permissions.bot` is checked in the channel before `run`.
- Permissions are names (`'BanMembers'`) or flags (`PermissionFlagsBits.BanMembers`). `PermissionFlagsBits`, `ChannelType` and `GatewayIntentBits` are re-exported from `discord-api-types`, so autocomplete and values always match Discord's.

## Checks

Commands decide what to do; nescord gives you the checks. `Checks` has static helpers that read the cache first and call Discord only on a miss, and they only return yes or no:

```ts
import { Checks, PermissionFlagsBits } from '@nescord/core';

if (!(await Checks.botOutranks(ctx.bot, ctx.guildId, target.id))) {
  return ctx.reply({ content: 'My role is below theirs.', ephemeral: true });
}
```

`isGuildOwner`, `highestRole` (owner is `Infinity`), `outranks(actor, target)`, `botOutranks(target)` and `hasPermissions(user, [..], channelId?)`. Checks like "is the bot owner" or "is this server allowed" are your own code: call your function at the top of `run`.

## Prefixes

`commands.text.prefix` takes a string, a list, or a function of the guild id (sync or async), so a bot with per-server prefixes reads its own database there. nescord doesn't store prefixes. DMs get an empty guild id.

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

## Running

Commands run on workers (or the monolith) after the cache update for that event. A slow command doesn't delay other events. A command that throws is logged and answered with "Something went wrong." unless you set `onError`. Slash commands Discord still knows but the bot doesn't are answered "This command is no longer available."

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

Autocomplete, user/message context-menu commands, cooldowns, localization, decorators (`@Command`, `@SubCommand({ permissions })`).
