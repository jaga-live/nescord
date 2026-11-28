# nescord

Write a Discord bot once. Run it as one process, or split it into gateway, worker and REST services when it grows, without changing your handlers.

> ⚠️ Pre-1.0. APIs may change before the stable release.

## Install

Needs Node.js 22 or newer (26 recommended, see `.nvmrc`).

```bash
npm install @nescord/core
```

`@nescord/core` includes `@nescord/rest` and `@nescord/ws`. Install those alone only if you need just the REST client or just the gateway.

## Ping-pong

```js
const { createBot } = require('@nescord/core');

const bot = createBot({ token: process.env.DISCORD_BOT_TOKEN });

bot.on('messageCreate', async (message) => {
  if (message.content === '!ping') await bot.messages.reply(message, 'pong');
});

bot.start();
```

## One process or split services

`NESCORD_ROLE` (or the `role` option) picks what a process runs. The bot code stays the same.

| Role | Runs | Scale |
|---|---|---|
| `all` (default) | gateway, handlers and REST in one process | one process |
| `gateway` | Discord gateway; forwards events to workers over HTTP | one |
| `worker` | receives events, runs your handlers | as many as you need |
| `rest` | REST proxy that owns the Discord rate limits for every worker | one |

```
Discord gateway ──► gateway ──HTTP POST /events──► worker(s) ──HTTP──► rest ──► Discord REST
```

Split settings go under `split`:

```js
createBot({
  token,
  split: {
    workerUrl: 'http://workers:3000/events', // gateway role
    workerPort: 3000,                        // worker role
    restUrl: 'http://rest:8080',             // worker role
    restPort: 8080,                          // rest role
    secret: process.env.NESCORD_SECRET,      // every split role
  },
});
```

- **Secret:** the `gateway`, `worker` and `rest` roles refuse to start without `split.secret` (or `NESCORD_SECRET`). Use the same long random value on every service; the worker and the REST proxy reject calls that don't carry it. Keep these ports on a private network as well.
- **Scaling workers:** `workerUrl` is one address. Put your load balancer or service there and run as many worker replicas behind it as you need; how you scale and roll them out is up to you. Workers keep no state of their own, so use a shared cache store once you run more than one.
- **No queue on the worker:** every event's handlers start as soon as it arrives, after the cache update for that event. A slow handler never holds up other events, and two events for the same guild can overlap, as with any event emitter.
- **Retries:** the gateway sends events in batches and retries a failed batch with exponential backoff (4 retries, 0.2 s up to 2 s), then drops it and counts it. While requests are in flight it buffers at most 20,000 packets, so a worker outage cannot run the gateway out of memory.
- **Rate limits:** `@discordjs/rest` queues per route and waits out 429s, but only within one process. The `rest` role gives every worker one shared limiter.

## Resources

Reads are cache-first; mutations call Discord and update the cache.

| Resource | Query | Mutation |
|---|---|---|
| `bot.guilds` | `get` | `edit`, `leave` |
| `bot.channels` | `get`, `list` | `create`, `edit`, `delete` |
| `bot.roles` | `list`, `get` | `create`, `edit`, `delete` |
| `bot.members` | `get`, `list`, `search` | `edit`, `timeout`, `addRole`, `removeRole`, `kick`, `ban`, `unban` |
| `bot.users` | `get`, `me` | `dm` |
| `bot.messages` | `get`, `list` | `send`, `reply`, `edit`, `delete`, `react` |

`get(..., { force: true })` skips the cache; `{ cacheOnly: true }` never calls Discord. A 404 resolves to `null`. Lists (`channels.list`, `members.list`, `members.search`, `messages.list`) always ask Discord and cache each result. Messages block mentions unless you set `allowed_mentions`. For anything else, use `bot.rest` (typed services returning `discord-api-types` objects) or `bot.rest.request(method, route, options)`.

### How the cache fills

Events update the cache before your handlers run, so a handler already sees the new state:

| Event | Cache |
|---|---|
| `guildCreate` | guild, its channels, its roles, the members Discord sends, their users |
| `guildUpdate` / `guildDelete` | guild updated / guild, roles and members removed (an outage keeps them) |
| `channelCreate`, `channelUpdate` / `channelDelete`, `threadDelete` | channel stored / removed |
| `roleCreate`, `roleUpdate`, `roleDelete` | the guild's role list is removed and reloads on the next read |
| `guildMemberAdd`, `guildMemberUpdate`, `guildMembersChunk`, `voiceStateUpdate` | member and user stored |
| `guildMemberRemove`, `guildBanAdd` | member removed |
| `messageCreate` | message, author and the author's member stored |
| `messageUpdate`, `messageDelete`, `messageDeleteBulk` | message removed (updates can be partial) |
| `interactionCreate` | the invoking member or user, and resolved users and members |
| `userUpdate` | user stored |

These events are always forwarded, even when `events` leaves them out.

### Editing the cache yourself

Every resource has `remember`, `forget` and `clear`. They only touch the cache, never Discord:

```js
const member = await bot.members.get(guildId, userId);

await bot.members.remember({ ...member, nick: 'cached nick' }); // write
await bot.members.forget(guildId, userId);                      // remove one
await bot.members.clear();                                      // remove all members
await bot.roles.remember(guildId, roles);                       // roles are one list per guild
```

`bot.<resource>.store` is the raw `CacheStore` when you need more.

## Commands

One definition works as a slash command and a text command. Put each in a file and point the bot at the folder:

```js
// commands/ping.js
const { command } = require('@nescord/core');

module.exports = command({
  name: 'ping',
  description: 'Check the bot is alive',
  run: (ctx) => ctx.reply('pong'),
});
```

```js
createBot({ token, commands: { path: path.join(__dirname, 'commands'), text: { prefix: '!' } } });
```

Options are typed from the definition, subcommands live in `commands/<name>/index.js`, and permissions are checked for both kinds. Slash commands register on start when `NESCORD_COMMANDS_SYNC=global` (or `guild:<id>`); only the process running shard 0 does it, and only when something changed. See [docs/COMMANDS.md](./docs/COMMANDS.md).

## Cache limits per resource

```js
createBot({
  token,
  cache: {
    resources: {
      member: { ttl: '5m', max: 50_000 },
      message: { ttl: '10m', max: 5_000 },
      user: { max: 0 }, // no caching for users
    },
  },
});
```

| Resource | Default TTL | Default max entries |
|---|---|---|
| guild | 1h | 10,000 |
| channel | 1h | 50,000 |
| role | 1h | 10,000 (one list per guild) |
| member | 10m | 100,000 |
| user | 1h | 100,000 |
| message | 10m | 10,000 |

Each resource gets its own store, so a burst of messages never evicts guilds. The default store is in memory (LRU). Other stores implement `CacheStore` and pass `runCacheStoreConformance`; Redis and MongoDB stores are next.

## Example

[`examples/bot`](./examples/bot): `npm start` runs the monolith; `npm run start:split` runs rest, worker and gateway locally.

## Develop

```bash
npm run build
npm test
```

## License

Apache-2.0
