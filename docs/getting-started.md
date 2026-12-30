# Getting started

This guide takes you from an empty folder to a running bot with a slash command.

## 1. Create the bot in Discord

1. Open the [Discord developer portal](https://discord.com/developers/applications) and create an application.
2. Under **Bot**, reset the token and copy it. Treat it like a password.
3. On the same page, turn on **Server Members Intent** and **Message Content Intent**. nescord asks for both by default (members for the cache, message content for text commands). You can ask for fewer, see [Events](./events.md#intents).
4. Under **OAuth2 → URL Generator**, tick the `bot` and `applications.commands` scopes and the permissions your bot needs, open the link and add the bot to a test server.

## 2. Install

You need Node.js 22 or newer.

```bash
mkdir my-bot && cd my-bot
npm init -y
npm install @nescord/core
```

Put the token in `.env` (and keep `.env` out of git):

```bash
DISCORD_BOT_TOKEN=your-token
```

## 3. Your first bot

```js
// index.js
const { createBot } = require('@nescord/core');

const bot = createBot({ token: process.env.DISCORD_BOT_TOKEN });

bot.on('ready', (ready) => console.log(`Logged in as ${ready.user.username}`));

bot.on('messageCreate', async (message) => {
  if (message.content === 'hello') {
    await bot.messages.reply(message, 'Hi!');
  }
});

bot.start();
```

```bash
node --env-file=.env index.js
```

Say `hello` in your server and the bot answers. `bot.on` takes any [event](./events.md), and `bot.messages`, `bot.members` and the other [resources](./resources.md) read from the cache and call Discord for you.

## 4. Add a command

Put each command in its own file:

```js
// commands/ping.js
const { command } = require('@nescord/core');

module.exports = command({
  name: 'ping',
  description: 'Check the bot is alive',
  run: (ctx) => ctx.reply('pong'),
});
```

Point the bot at the folder:

```js
// index.js
const path = require('node:path');
const { createBot } = require('@nescord/core');

const bot = createBot({
  token: process.env.DISCORD_BOT_TOKEN,
  commands: {
    path: path.join(__dirname, 'commands'),
    text: { prefix: '!' },
  },
});

bot.start();
```

`!ping` and `@YourBot ping` work right away.

## 5. Register slash commands

Discord only shows `/ping` once the command is registered. nescord does it on start when you ask it to, and sends nothing when nothing changed:

```bash
# while developing: one server, shows up instantly
NESCORD_COMMANDS_SYNC=guild:<your server id> node --env-file=.env index.js

# in production: every server
NESCORD_COMMANDS_SYNC=global node --env-file=.env index.js
```

Copy your server id with Developer Mode on (Discord settings → Advanced), then right-click the server. More in [Commands](./commands.md#registering-slash-commands).

## 6. Stop cleanly

`bot.stop()` lets running handlers and commands finish, then disconnects:

```js
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await bot.stop();
    process.exit(0);
  });
}
```

## Logs

nescord writes JSON lines to stdout (and errors to stderr). Set `NESCORD_LOG_DEBUG=1` to see debug lines too. To use your own logger, pass any object with `info`, `warn` and `error` (and optionally `debug`) methods as `logger`.

## TypeScript

Types ship with the packages. Use `import { createBot, command } from '@nescord/core'`; command options are typed from their definition (see [Commands](./commands.md)).

## Next

- [Events](./events.md): every event, its data, and how to choose which ones you get.
- The [example bot](../examples/README.md) uses every feature once.
