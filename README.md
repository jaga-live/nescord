# nescord

Write a Discord bot once. Run it as one process, or split it into gateway, worker and REST services when it grows, without changing your code.

> Pre-1.0: APIs may change before the stable release.

- **One codebase, any size.** `all` runs everything in one process. `gateway`, `worker` and `rest` run the same code as separate services, and you add worker replicas behind a load balancer.
- **Discord's own data, typed.** Events and resources are Discord's fields in camelCase, typed from [`discord-api-types`](https://github.com/discordjs/discord-api-types).
- **A cache per resource.** Guilds, channels, roles and members are cached by default, each with its own TTL and size, in memory, Redis or MongoDB.
- **Commands.** One definition is both a slash command and a text command, with typed options, permissions, cooldowns and hooks.
- **Plain `await` for answers.** Wait for a button click, a modal or a reply in the middle of a command, even across worker replicas.

## Install

Needs Node.js 22 or newer.

```bash
npm install @nescord/core
```

## Quick start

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

bot.on('guildMemberAdd', (member) => {
  console.log(`${member.user.username} joined ${member.guildId}`);
});

bot.start();
```

Turn on the **Server Members** and **Message Content** intents for your bot in the Discord developer portal, then run it: `!ping` works right away, and `NESCORD_COMMANDS_SYNC=guild:<your server id>` registers `/ping` in your server. [Getting started](./docs/getting-started.md) walks through every step.

## Guides

Read them in this order the first time:

| Guide | What it covers |
|---|---|
| [Getting started](./docs/getting-started.md) | Create the app, run your first bot, register slash commands, stop cleanly |
| [Events](./docs/events.md) | Handlers, event data, choosing events and intents |
| [Resources and REST](./docs/resources.md) | `bot.guilds`, `bot.members`, `bot.messages`, ... and raw Discord calls |
| [Cache](./docs/cache.md) | What is cached, how it stays fresh, Redis and MongoDB stores |
| [Commands](./docs/commands.md) | Slash and text commands: options, permissions, checks, cooldowns, hooks |
| [Waiting for answers](./docs/waiting-for-answers.md) | `await` a button click, a modal or a message |
| [HTTP interactions](./docs/http-interactions.md) | Receive interactions on a URL instead of the gateway |
| [Split mode](./docs/split-mode.md) | Gateway, workers and a REST proxy as separate services; deploys |

## Example bot

[`examples/bot`](./examples/bot) is a complete bot that uses every feature once. `npm start` runs it as one process and `npm run start:split` as three services. See [examples/README.md](./examples/README.md).

## Packages

| Package | What it is |
|---|---|
| [`@nescord/core`](./apps/core) | `createBot`: events, resources, cache, commands. Includes the two below. |
| [`@nescord/rest`](./apps/rest) | Discord REST client and a rate-limit proxy, on `@discordjs/rest` |
| [`@nescord/ws`](./apps/ws) | Gateway connection and event forwarding, on `@discordjs/ws` |

Most bots only install `@nescord/core`.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Working with an AI coding agent? [AGENTS.md](./AGENTS.md) has the rules for this repo. Security reports: [SECURITY.md](./SECURITY.md).

## License

Apache-2.0
