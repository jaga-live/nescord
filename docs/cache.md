# Cache

nescord keeps a cache per resource so most reads never call Discord. Each resource has its own store, time to live and size, so a burst of messages never pushes guilds out.

## What is cached

Guilds, channels, roles and members are cached by default. The rest are opt-in.

| Resource | On by default | Default TTL | Default max (memory) | API |
|---|---|---|---|---|
| guild | yes | 1h | 10,000 | `bot.guilds` |
| channel | yes | 1h | 50,000 | `bot.channels` |
| role | yes | 1h | 10,000 (one list per guild) | `bot.roles` |
| member | yes | 10m | 100,000 | `bot.members` |
| user | no | 1h | 100,000 | `bot.users` |
| message | no | 10m | 10,000 | `bot.messages` |
| auditLog | no | 5m | 10,000 | `bot.auditLogs` |
| ban | no | 1h | 50,000 | `bot.bans` |
| voiceState | no | 1h | 50,000 | `bot.voiceStates` |

`true` turns a resource on with the defaults, an object sets your own limits, `false` turns a default one off:

```js
createBot({
  token,
  cache: {
    resources: {
      member: { ttl: '5m', max: 50_000 },
      user: true,
      auditLog: { ttl: '30s' }, // recent entries only, e.g. for anti-nuke checks
      role: false,
    },
  },
});
```

A resource that is off still works: its reads go to Discord every time.

## How the cache stays fresh

Events update the cache before your handlers run:

| Event | Cache |
|---|---|
| `guildCreate` | the guild, its channels, roles, the members Discord sends, their users, voice states |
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

A resource only takes these writes when it is cached. The events your cached resources need (`CACHE_EVENTS`) are always delivered, even when your `events` list leaves them out. Each event is written as it arrives.

## Editing the cache yourself

Every resource has `remember`, `forget` and `clear`. They only touch the cache, never Discord:

```js
const member = await bot.members.get(guildId, userId);

await bot.members.remember({ ...member, nick: 'cached nick' }); // write
await bot.members.forget(guildId, userId);                      // remove one
await bot.members.clear();                                      // remove all members
await bot.roles.remember(guildId, roles);                       // roles are one list per guild
```

`bot.<resource>.store` is the underlying store when you need more.

## Stores: memory, Redis, MongoDB

The default store is in memory (least recently used entries leave first, plus the TTL). It is right for one process. Several workers need Redis or MongoDB, so they all see the same cache; the `worker` role refuses to start with memory.

Install the driver yourself and pass a connected client. nescord never opens or closes it.

```js
const { createBot, redis, mongo } = require('@nescord/core');
const { createClient } = require('redis'); // or: new (require('ioredis'))(url)
const { MongoClient } = require('mongodb');

const client = await createClient({ url: process.env.REDIS_URL }).connect();
createBot({ token, cache: { store: redis({ client, prefix: 'mybot:' }) } });

const mongoClient = await new MongoClient(process.env.MONGO_URL).connect();
createBot({ token, cache: { store: mongo({ db: mongoClient.db('mybot') }) } });
```

- **Redis** (`redis` or `ioredis`): one key per entry, `<prefix><resource>:<key>`, holding JSON with a native TTL. Set `maxmemory-policy volatile-lru`. `clear()` uses `SCAN`, which covers a single Redis server, not every node of a Redis Cluster.
- **MongoDB**: one collection per resource (`nescord_member`, ...), documents `{ _id, v, exp }`. A TTL index on `exp` (created on first write) removes expired entries, and reads skip anything already past `exp`.
- `max` only applies in memory; Redis and MongoDB entries leave by TTL.
- Every store saves JSON, so all three return the same data (undefined fields dropped, dates as strings).
- One store can hold every resource; a single resource can use another with `resources.<name>.store`.

## Your own store

Implement `CacheStore` and check it with `runCacheStoreConformance`, the same suite the built-in stores pass:

```ts
import { test } from 'node:test';
import { runCacheStoreConformance } from '@nescord/core';

runCacheStoreConformance('MyStore', { test, create: () => new MyStore() });
```

## Next

[Commands](./commands.md): slash and text commands from one definition.
