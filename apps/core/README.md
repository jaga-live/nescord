# @nescord/core

Write a Discord bot once and run it as one process, or as split gateway, worker and REST services, without changing your handlers. This is the package most bots use. It is part of [nescord](https://github.com/jaga-live/nescord#readme).

## Install

You need Node.js 22 or newer.

```bash
npm install @nescord/core
```

It includes [`@nescord/rest`](https://github.com/jaga-live/nescord/blob/main/apps/rest/README.md) and [`@nescord/ws`](https://github.com/jaga-live/nescord/blob/main/apps/ws/README.md), and re-exports what they export.

## Quick start

1. Create a bot in the [Discord developer portal](https://discord.com/developers/applications), copy its token and turn on **Server Members Intent** and **Message Content Intent**.
2. Put `DISCORD_BOT_TOKEN=your-token` in a file named `.env`.
3. Write `index.js`:

```js
const { createBot, command } = require('@nescord/core');

const ping = command({
  name: 'ping',
  description: 'Check the bot is alive',
  run: (ctx) => ctx.reply('pong'),
});

const bot = createBot({
  token: process.env.DISCORD_BOT_TOKEN,
  commands: { list: [ping], text: { prefix: '!' } },
});

bot.on('ready', (ready) => console.log(`Logged in as ${ready.user.username}`));

bot.start();
```

4. Run `node --env-file=.env index.js` and type `!ping` in your server.

To get `/ping` as well, start once with `NESCORD_COMMANDS_SYNC=guild:<your server id>`. The full walkthrough is in [Getting started](https://github.com/jaga-live/nescord/blob/main/docs/getting-started.md).

## What you get

| You want to | Use | Guide |
|---|---|---|
| React to Discord events | `bot.on(event, handler)` | [Events](https://github.com/jaga-live/nescord/blob/main/docs/events.md) |
| Read and change guilds, channels, roles, members, messages | `bot.guilds`, `bot.members`, `bot.messages`, ... | [Resources](https://github.com/jaga-live/nescord/blob/main/docs/resources.md) |
| Cache in memory, Redis or MongoDB | the `cache` option | [Cache](https://github.com/jaga-live/nescord/blob/main/docs/cache.md) |
| Add slash and text commands | `command()` and the `commands` option | [Commands](https://github.com/jaga-live/nescord/blob/main/docs/commands.md) |
| Wait for a click, a modal or a message | `bot.awaitComponent`, `bot.awaitModal`, `bot.awaitMessage` | [Waiting for answers](https://github.com/jaga-live/nescord/blob/main/docs/waiting-for-answers.md) |
| Receive interactions on a URL | the `interactions` option | [HTTP interactions](https://github.com/jaga-live/nescord/blob/main/docs/http-interactions.md) |
| Run as separate services | the `role` and `split` options | [Split mode](https://github.com/jaga-live/nescord/blob/main/docs/split-mode.md) |

## `createBot` options

Only `token` is required.

| Option | What it sets | Default |
|---|---|---|
| `token` | Your bot token | required |
| `role` | `all`, `gateway`, `worker` or `rest` | `NESCORD_ROLE`, else `all` |
| `intents` | Gateway intents | `DEFAULT_INTENTS`, which includes the two privileged ones above |
| `events` | Forward only these events. Events the cache and commands need are still sent | every event |
| `gateway` | `shardCount`, `shardIds`, `shardsPerWorker`, `presence` | Discord's shard count, all shards, main thread |
| `split` | Addresses, ports, forwarder settings and the shared `secret` | none |
| `cache` | What is cached, where and for how long | guilds, channels, roles and members in memory |
| `commands` | Commands (`path` or `list`), text prefix, slash sync | no commands |
| `interactions` | HTTP interactions endpoint | off |
| `collectors` | Redis client and answers for `await...` across workers | none |
| `logger` | Your own logger | JSON lines on stdout and stderr |

`bot.start()` starts the process. `bot.stop()` lets running handlers finish, then disconnects.

## Environment variables

nescord does not read your token from the environment: pass it as `token`. It does read these:

| Variable | What it does |
|---|---|
| `NESCORD_ROLE` | The role, when the `role` option is not set |
| `NESCORD_SECRET` | The shared secret between services, when `split.secret` is not set |
| `NESCORD_COMMANDS_SYNC` | `off`, `global` or `guild:<id>[,<id>]`; overrides `commands.sync` |
| `NESCORD_LOG_DEBUG` | Set to `1` to print debug logs |
| `DISCORD_PUBLIC_KEY` | Your app's public key for HTTP interactions, when `interactions.publicKey` is not set |

## Example

[`examples/bot`](https://github.com/jaga-live/nescord/tree/main/examples/bot) uses every feature once.

## License

Apache-2.0
