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

## Shards and guild count

Every handler gets a second argument with the shard the event came from, and command contexts have the same fields:

```js
bot.on('messageCreate', (message, { shardId, shardCount }) => { /* ... */ });

command({ name: 'ping', description: 'Pong', run: (ctx) => ctx.reply(`shard ${ctx.shardId} of ${ctx.shardCount}`) });
```

`await bot.guilds.count()` returns how many guilds the bot is in across every shard and worker. It is Discord's approximate count from `GET /applications/@me` (one REST call, refreshed by Discord), so it stays right in split mode, where no single worker sees every guild.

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
- **Scaling workers:** `workerUrl` is one address. Put your load balancer or service there and run as many worker replicas behind it as you need; how you scale and roll them out is up to you.
- **Shared cache:** the `worker` role refuses to start with the in-memory store; set `cache.store` to `redis({ client })` or `mongo({ db })` so every replica sees the same cache. The memory store is for the `all` role.
- **No queue on the worker:** every event's handlers start as soon as it arrives, after the cache update for that event. A slow handler never holds up other events, and two events for the same guild can overlap, as with any event emitter.
- **Retries:** the gateway sends events in batches and retries a failed batch with exponential backoff (4 retries, 0.2 s up to 2 s), then drops it and counts it. While requests are in flight it buffers at most 20,000 packets, so a worker outage cannot run the gateway out of memory.
- **Rate limits:** `@discordjs/rest` queues per route and waits out 429s, but only within one process. The `rest` role gives every worker one shared limiter.

## Event data

Handlers and resources get Discord's own fields in camelCase, typed from [`discord-api-types`](https://github.com/discordjs/discord-api-types), so `message.referencedMessage` or `role.colors.primaryColor` are there as Discord documents them. A field Discord leaves out stays out. nescord adds only a few ids such as `guildId` (`null` in DMs); the [full list](apps/ws/README.md#event-data) is in the gateway README.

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
| `guildCreate` | guild, its channels, its roles, the members Discord sends, their users, voice states |
| `guildUpdate` / `guildDelete` | guild updated (join date and member count kept) / guild, roles and members removed (an outage keeps them) |
| `channelCreate`, `channelUpdate` / `channelDelete`, `threadDelete` | channel stored / removed |
| `roleCreate`, `roleUpdate`, `roleDelete` | the guild's role list is removed and reloads on the next read |
| `guildMemberAdd`, `guildMemberUpdate`, `guildMembersChunk` | member and user stored |
| `voiceStateUpdate` | voice state stored (removed when they leave), member stored |
| `guildMemberRemove` | member removed |
| `guildBanAdd` / `guildBanRemove` | member removed and ban stored / ban removed |
| `guildAuditLogEntryCreate` | audit log entry stored |
| `messageCreate` | message, author and the author's member stored |
| `messageUpdate`, `messageDelete`, `messageDeleteBulk` | message removed (updates can be partial) |
| `interactionCreate` | the invoking member or user, and resolved users and members |
| `userUpdate` | user stored |

A resource only takes these writes when its cache is on. The events of your cached resources are always forwarded, even when `events` leaves them out. Each event is written as it arrives; there is no per-guild ordering.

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

Options are typed from the definition, subcommands live in `commands/<name>/index.js`, and permissions are checked for both kinds. Commands also get `before`/`after` hooks, cooldowns (several windows, any mix of user/channel/server) shared through your cache store, per-message prefixes, replaceable built-in answers and yes/no checks like `ctx.canModerate(member)` and `ctx.outranks(member)`; interactions can arrive over HTTP as well as the gateway. Slash commands register on start when `NESCORD_COMMANDS_SYNC=global` (or `guild:<id>`); only the process running shard 0 does it, and only when something changed. See [docs/COMMANDS.md](./docs/COMMANDS.md).

## Choosing what to cache

Guilds, channels, roles and members are cached by default. Everything else is opt-in: `true` uses the default limits, an object sets your own, `false` turns a default one off.

```js
createBot({
  token,
  cache: {
    resources: {
      member: { ttl: '5m', max: 50_000 },
      user: true,
      auditLog: { ttl: '30s' }, // recent entries only, e.g. for anti-nuke checks
      ban: true,
      voiceState: true,
      role: false,              // turn a default one off
    },
  },
});
```

| Resource | On by default | Default TTL | Default max (memory) | API |
|---|---|---|---|---|
| guild | yes | 1h | 10,000 | `bot.guilds` |
| channel | yes | 1h | 50,000 | `bot.channels` |
| role | yes | 1h | 10,000 (one list per guild) | `bot.roles` |
| member | yes | 10m | 100,000 | `bot.members` |
| user | no | 1h | 100,000 | `bot.users` |
| message | no | 10m | 10,000 | `bot.messages` |
| auditLog | no | 5m | 10,000 | `bot.auditLogs` (`get`, `list`) |
| ban | no | 1h | 50,000 | `bot.bans` (`get`, `list`, `add`, `remove`) |
| voiceState | no | 1h | 50,000 | `bot.voiceStates` (`get`) |

A resource that is off still works: reads go to Discord every time. Each resource gets its own store, so a burst of messages never evicts guilds.

## Cache stores: memory, Redis, MongoDB

The default store is in memory (an LRU with TTL) and works for the `all` role. The `worker` role needs Redis or MongoDB, so every worker sees the same cache. Install the driver yourself and pass a connected client; nescord never opens or closes it.

```js
const { createBot, redis, mongo } = require('@nescord/core');
const { createClient } = require('redis'); // or: new (require('ioredis'))(url)
const { MongoClient } = require('mongodb');

const client = await createClient({ url: process.env.REDIS_URL }).connect();
createBot({ token, cache: { store: redis({ client, prefix: 'mybot:' }) } });

const mongoClient = await new MongoClient(process.env.MONGO_URL).connect();
createBot({ token, cache: { store: mongo({ db: mongoClient.db('mybot') }) } });
```

- **Redis** (`redis` or `ioredis`): one key per entry, `<prefix><resource>:<key>`, holding the JSON value with a native TTL. Plain keys spread evenly over a cluster and avoid huge per-guild hashes. `clear(prefix)` uses `SCAN`, so it does not cover a Redis Cluster yet. Set `maxmemory-policy volatile-lru`.
- **MongoDB**: one collection per resource (`nescord_member`, ...), documents `{ _id: key, v: json, exp }`. Reads and prefix clears use the `_id` index; a TTL index on `exp` (created on first write) removes expired entries, and reads skip anything past `exp` because MongoDB only removes them about once a minute.
- `max` only applies to the memory store; Redis and MongoDB entries leave by TTL.
- Every store saves values as JSON, so all three return exactly the same data (undefined fields dropped, Dates as strings). A store mixes resources by its own name or prefix; per resource you can still pick another store with `resources.<name>.store`.
- Custom stores implement `CacheStore` and must pass `runCacheStoreConformance`.

## Example

[`examples/bot`](./examples/bot): `npm start` runs the monolith; `npm run start:split` runs rest, worker and gateway locally.

## Develop

```bash
npm run build
npm test            # Redis and MongoDB tests are skipped
npm run test:stores # starts throwaway Redis and MongoDB in Docker on free ports, runs everything, removes them
```

## License

Apache-2.0
