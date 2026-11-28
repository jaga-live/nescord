# @nescord/core

Write a Discord bot once and run it as one process, or as split gateway, worker and REST services, without changing your handlers. Part of [nescord](https://github.com/jaga-live/nescord#readme), which has the full documentation.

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

- `createBot`: roles `all`, `gateway`, `worker` and `rest`, chosen with the `role` option or `NESCORD_ROLE`.
- Resources (`bot.guilds`, `bot.channels`, `bot.roles`, `bot.members`, `bot.users`, `bot.messages`): cache-first reads, mutations that write back, and `remember`/`forget`/`clear` to edit the cache yourself.
- Cache: guilds, channels, roles and members by default; users, messages, audit log entries, bans and voice states opt-in. Filled by gateway events and REST reads, with a TTL per resource. Stores: memory (built in), `redis({ client })` (node-redis or ioredis) and `mongo({ db })`.
- Commands: one definition serves a slash command and a text command.

Includes `@nescord/rest` and `@nescord/ws`.
