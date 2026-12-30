# nescord

Write a Discord bot once. Run it as one process, or split it into gateway, worker and REST services when it grows, without changing your code.

> **Pre-1.0.** APIs may change before the stable release. `@nescord/core` is not on npm yet, so [install it from source](#install).

- **One codebase, any size.** `all` runs everything in one process. `gateway`, `worker` and `rest` run the same code as separate services, and you add worker replicas behind a load balancer.
- **Discord's own data, typed.** Events and resources are Discord's fields in camelCase, typed from [`discord-api-types`](https://github.com/discordjs/discord-api-types).
- **A cache per resource.** Guilds, channels, roles and members are cached by default, each with its own TTL and size, in memory, Redis or MongoDB.
- **Commands.** One definition is both a slash command and a text command, with typed options, permissions, cooldowns and hooks.
- **Plain `await` for answers.** Wait for a button click, a modal or a reply in the middle of a command, even across worker replicas.

## Install

You need Node.js 22 or newer.

Until the packages are published, build them from this repository:

```bash
git clone https://github.com/jaga-live/nescord.git
cd nescord
npm install
npm run pack:rest
npm run pack:ws
npm run pack:core
```

Then, in your own project folder next to `nescord`:

```bash
npm install ../nescord/apps/rest/*.tgz ../nescord/apps/ws/*.tgz ../nescord/apps/core/*.tgz
```

## Quick start

**1. Create the bot.** In the [Discord developer portal](https://discord.com/developers/applications), create an application and copy its token under **Bot**. On the same page, turn on **Server Members Intent** and **Message Content Intent**. Under **OAuth2 → URL Generator**, tick `bot` and `applications.commands`, then the **View Channels** and **Send Messages** permissions, and open the link to add the bot to a test server.

**2. Save the token** in a file named `.env`, and keep that file out of git:

```bash
DISCORD_BOT_TOKEN=your-token
```

**3. Write `index.js`:**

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

**4. Run it:**

```bash
node --env-file=.env index.js
```

Type `!ping` in your server and the bot answers `pong`.

**5. Register the slash command** so `/ping` shows up too. Put your server id after `guild:`:

```bash
NESCORD_COMMANDS_SYNC=guild:123456789012345678 node --env-file=.env index.js
```

[Getting started](./docs/getting-started.md) explains each step, including command folders and stopping cleanly.

## Grow into services

The same `index.js` runs as separate processes. Set `NESCORD_ROLE` to `rest`, `worker` or `gateway`; the services also need a shared secret, a shared cache (Redis or MongoDB) and each other's addresses in your `createBot` options. [Split mode](./docs/split-mode.md) lists every setting.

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

[`examples/bot`](./examples/bot) is a complete bot that uses every feature once. In the cloned repository:

```bash
cp examples/bot/.env.example examples/bot/.env   # add your DISCORD_BOT_TOKEN
npm install && npm run build
npm start
```

`npm run start:split` runs it as three services and needs Redis. [examples/README.md](./examples/README.md) has the details.

## Packages

Most bots only need `@nescord/core`.

| Package | What it is |
|---|---|
| [`@nescord/core`](./apps/core/README.md) | `createBot`: events, resources, cache, commands. Includes the two below. |
| [`@nescord/rest`](./apps/rest/README.md) | Discord REST client and a rate-limit proxy, on `@discordjs/rest` |
| [`@nescord/ws`](./apps/ws/README.md) | Gateway connection and event forwarding, on `@discordjs/ws` |

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Working with an AI coding agent? [AGENTS.md](./AGENTS.md) has the rules for this repo. Security reports: [SECURITY.md](./SECURITY.md).

## License

Apache-2.0
