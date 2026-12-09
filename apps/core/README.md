# @nescord/core

Write a Discord bot once and run it as one process, or as split gateway, worker and REST services, without changing your handlers. Part of [nescord](https://github.com/jaga-live/nescord#readme); start with [Getting started](https://github.com/jaga-live/nescord/blob/main/docs/getting-started.md).

```bash
npm install @nescord/core
```

```js
const { createBot } = require('@nescord/core');

const bot = createBot({ token: process.env.DISCORD_BOT_TOKEN });

bot.on('messageCreate', async (message) => {
  if (message.content === '!ping') await bot.messages.reply(message, 'pong');
});

bot.start();
```

- Roles `all`, `gateway`, `worker` and `rest`, chosen with the `role` option or `NESCORD_ROLE`: [split mode](https://github.com/jaga-live/nescord/blob/main/docs/split-mode.md).
- [Events](https://github.com/jaga-live/nescord/blob/main/docs/events.md) with Discord's own fields in camelCase, typed from `discord-api-types`.
- [Resources](https://github.com/jaga-live/nescord/blob/main/docs/resources.md) (`bot.guilds`, `bot.members`, `bot.messages`, ...) that read from a [cache](https://github.com/jaga-live/nescord/blob/main/docs/cache.md) in memory, Redis or MongoDB.
- [Commands](https://github.com/jaga-live/nescord/blob/main/docs/commands.md): one definition is a slash command and a text command.
- [Waiting for answers](https://github.com/jaga-live/nescord/blob/main/docs/waiting-for-answers.md): `await` a click, a modal or a message.
- [HTTP interactions](https://github.com/jaga-live/nescord/blob/main/docs/http-interactions.md).

Includes `@nescord/rest` and `@nescord/ws`.
