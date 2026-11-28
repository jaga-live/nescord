# Changelog

Notable changes to `@nescord/ws`, `@nescord/rest` and `@nescord/core`. The three packages are released together.

## Unreleased

Rewrite of all three packages.

### Added

- `Checks` (`isGuildOwner`, `highestRole`, `outranks`, `botOutranks`, `hasPermissions`) and re-exports of `PermissionFlagsBits`, `ChannelType` and `GatewayIntentBits`; `permissions` accept flags as well as names.
- `createBot` with the roles `all`, `gateway`, `worker` and `rest`; the same handlers run in every role.
- Gateway to worker event forwarding over HTTP in batches, with retries. The gateway sends to one worker address (`split.workerUrl`), so workers scale behind your own load balancer.
- `RestProxy`, so every worker shares one set of Discord rate limits.
- Cache with its own TTL and size limit per resource, and an in-memory store.
- Slash and text commands from one definition, loaded from a folder.
- Typed events for interactions, threads, scheduled events, member chunks, emojis and stickers, plus new events: auto moderation (rules and action executions), entitlements, poll votes, `threadMemberUpdate`, `guildScheduledEventUserAdd/Remove` and `userUpdate`. `ready` now includes `guildIds`, `sessionId` and `resumeGatewayUrl`.

- Events fill the cache: `guildCreate` (now a `GuildCreateDto` with `roles`, `channels`, `threads`, `members`) seeds guild, channels, roles and members; members, users, message authors, voice states and interaction members are cached too. `CACHE_EVENTS` are always forwarded, even when `events` leaves them out.
- `remember` and `forget` on every resource (`roles.remember(guildId, roles)`, `users.forget`) to edit the cache by hand.
- REST services return `discord-api-types` objects instead of `unknown`.
- Handlers get a second argument `{ shardId, shardCount }`, and command contexts have `shardId` and `shardCount`; gateway packets carry the shard count (`n`) once the shard is ready.
- `bot.guilds.count()`: the bot's guild count across every shard (Discord's approximate count).
- Redis (`redis({ client })`, node-redis or ioredis) and MongoDB (`mongo({ db })`) cache stores, both passing the shared conformance suite; `npm run test:stores` runs them against throwaway Docker containers.
- Opt-in caches for audit log entries (`bot.auditLogs`), bans (`bot.bans`) and voice states (`bot.voiceStates`). Audit log entries have `createdAt`; bans have `reason` when read from REST; `guildCreate` carries `voiceStates`; `rest.guild.getVoiceState`.

### Changed

- Node.js 22 or newer (Node 20 is end of life); `.nvmrc` pins 26, the active LTS. Built with TypeScript 6.
- `createBot` throws at once without a token.
- The `worker` role requires a shared cache store (`redis()` or `mongo()`) and refuses the in-memory one. `CacheStore` gained an optional `local` flag (true for the memory store).
- Only guilds, channels, roles and members are cached by default. Users and messages are now opt-in (`cache.resources.user: true`). Resources accept `true`/`false` as well as `{ ttl, max }`.
- The memory store copies values through JSON instead of `structuredClone`, so it returns exactly what Redis and MongoDB return.
- `guildDelete` with `unavailable: true` (an outage) keeps that guild's cache.

- `bot.start()` now rejects with a real `Error` when the gateway can't connect (for refused privileged intents: the 4014 hint, with the original error as `cause`), instead of `undefined`.
- The default logger labels every line `pkg: "nescord"`; core's logs no longer say `@nescord/rest`.
- The `gateway`, `worker` and `rest` roles require `split.secret` (or `NESCORD_SECRET`). The worker and the REST proxy reject calls without it.
- Licence metadata corrected to Apache-2.0.
- Events that can come from DMs (messages, reactions, deletes, poll votes, interactions) have `guildId: null` there instead of `''`.
- `guildDelete` is `{ id, unavailable }` and `guildMemberRemove` is `{ guildId, user }`, matching what Discord sends.
- Members nested in reactions, typing and voice states now have their `guildId` set.
- Message `embeds` and `components` use camelCase keys. Command contexts get an `InteractionDto` as `interaction`.
- Removed fields bots do not use: guild `splash` and `premiumProgressBarEnabled`, channel `videoQualityMode`, message `tts`.

### Removed

- gRPC transport and proto files.
