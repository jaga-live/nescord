# nescord example bot

[`bot/`](./bot/) is a complete bot in plain JavaScript. It uses every part of nescord once, and the same code runs as one process or as split services.

## Run it

1. Create an application in the [Discord developer portal](https://discord.com/developers/applications), add a bot, and turn on **Server Members** and **Message Content** under *Privileged Gateway Intents*.
2. Configure and start:

```bash
cp examples/bot/.env.example examples/bot/.env   # add DISCORD_BOT_TOKEN and OWNER_ID (/admin stays off without it)
npm install && npm run build

npm start              # one process, cache in memory
npm run start:split    # rest, worker and gateway as three processes
```

Split mode needs a shared cache, because workers refuse the in-memory one. Set `REDIS_URL` in `.env`, for example with a local Redis from `docker run -d -p 6379:6379 redis:8-alpine`.

Slash commands only appear once registered. In development, register them in one server (instant) by setting `NESCORD_COMMANDS_SYNC=guild:<your server id>` in `.env`, or without starting the bot:

```bash
npm run sync --workspace=examples/bot -- guild:<your server id>
```

Every command also works as text: `/ping`, `!ping`, `@Bot ping`. `/help` lists them all.

## Files

```
bot/
  bot.js              createBot(): events, presence, split, commands, cache
  index.js            event handlers, start and stop
  prefixes.js         text prefixes per server
  sync-commands.js    register slash commands from a deploy step
  commands/           one file per command; a folder with index.js is one command too
```

## Where each feature lives

| Feature | File |
|---|---|
| Roles (`all`, `gateway`, `worker`, `rest`) and split settings | `bot.js`, `NESCORD_ROLE`, `npm run start:split` |
| Event filter, presence, cache limits, shared `onError` | `bot.js` |
| Event handlers, `off()`, cache seeded by `guildCreate` | `index.js` |
| Simplest command, alias, DMs, shard id and count | `commands/ping.js` |
| Guild count across all shards (`bot.guilds.count()`) | `info.js` (`bot`) |
| Shard of an event (handler's second argument) | `index.js` (`guildCreate`) |
| Listing loaded commands | `commands/help.js` |
| Integer, boolean, string choices, channel, attachment options | `roll.js`, `say.js`, `file.js` |
| `defer`, `reply`, `followUp`, ephemeral replies | `info.js`, `roll.js`, `mod/purge.js` |
| Subcommands inline | `info.js`, `prefix.js` |
| Folder command with subcommands in their own files | `commands/mod/` |
| Subcommand group | `admin.js` (`/admin cache ...`) |
| User, member and role options | `mod/*`, `info.js` |
| Permissions (hide the command, checked on every run) | `say.js`, `mod/*`, `admin.js` |
| Slash-only and text-only subcommands | `admin.js` (`rename`, `rest`) |
| Cache-first reads, `force`, `cacheOnly` | `info.js`, `admin.js` (`cache show`) |
| Editing the cache: `remember`, `clear` | `admin.js` (`cache edit`, `cache clear`) |
| Opt-in caches (users, audit log, bans, voice states), shared Redis cache via `REDIS_URL` | `bot.js` |
| `before`/`after` hooks, custom answers (`messages`), `onUnknown` custom replies, HTTP interactions | `bot.js` |
| Per-message prefixes, `ctx.prefix`, returned answers | `prefixes.js`, `prefix.js`, `roll.js` |
| Cooldown with two windows, `editReply` | `ping.js` |
| `defer` option, `botHasPermission`, `send` | `say.js` |
| `deleteReply` | `mod/purge.js` |
| Single checks (`isGuildOwner`, `outranks`, `botOutranks`) for a message per case; `canModerate`, `canManageRole` | `mod/ban.js`, `mod/index.js`, `admin.js` (`roles`) |
| `enabled`, `meta`, a command-level `before` | `admin.js` |
| Leaf metadata (`category`, `meta`, `description`), `hasPermission` in `/help` | `help.js` |
| Modal (`showModal`) and its submit with `bot.respond` | `feedback.js`, `index.js` |
| Audit log entries | `index.js` (`guildAuditLogEntryCreate`) |
| Bans and voice states from the cache | `mod/index.js` (`unban`), `info.js` (`user`) |
| Mutations: messages, members, roles, channels, guild | `say.js`, `mod/*`, `admin.js` |
| Direct messages | `dm.js` |
| Typed REST services and raw requests | `admin.js` (`rest`) |
| Per-command `onError` (`false` passes the error on) | `dm.js`, `mod/ban.js` |
| Role hierarchy checks (`Checks`) | `mod/ban.js`, `mod/timeout.js` |
| Per-server prefixes | `prefixes.js`, `commands/prefix.js` |
| Slash command registration | `NESCORD_COMMANDS_SYNC`, `sync-commands.js` |

`/admin` changes real things in your server, so it only works for `OWNER_ID`. Try it in a test server.
