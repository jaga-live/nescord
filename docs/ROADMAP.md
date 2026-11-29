# nescord roadmap

Status: pre-1.0 rewrite (2026-11-11). The Nescord vault (`wiki/concepts/roadmap`, `decisions`, `architecture`, `cache`) holds the detailed, always-current version of this page.

## Where it stands

- Packages: `@nescord/ws` (gateway and HTTP event forwarder), `@nescord/rest` (typed client and rate-limit proxy), `@nescord/core` (`createBot`, dispatcher, event server, resources, cache). Released together.
- One codebase runs as `all`, or as split `gateway`, `worker` and `rest` roles, chosen by `role` or `NESCORD_ROLE`. The gateway sends batched HTTP to one worker address (`split.workerUrl`, your load balancer), with retry, exponential backoff and a required shared secret (also checked by the REST proxy). Workers handle each event as it arrives; there is no per-guild queue.
- Cache: one store per resource (guild, channel, role, member, user, message) with its own `ttl` and `max`; memory store done.
- Commands: one typed definition per file serves slash and text commands, loaded from a folder (`commands.path`); slash registration via `NESCORD_COMMANDS_SYNC` (default off), only from the shard-0 process and only on change. Also: `before`/`after` hooks, `enabled`, cooldowns counted in a shared store, prefix functions of the message (empty prefix allowed), `onUnknown` for unknown text commands, replaceable built-in answers (`commands.messages`), `ctx.send`/`editReply`/`deleteReply`/`showModal`, auto `defer`, yes/no checks (`ctx.hasPermission`, `outranks`, `botOutranks`, `outranksRole`, `canModerate`, `canManageRole`, ...), members by name in text options, and an HTTP interactions endpoint (`interactions`, `bot.respond`). See `docs/COMMANDS.md`.
- Events: 60 typed events, including interactions, threads, scheduled events, auto moderation, entitlements and poll votes; other dispatches are available through `raw`. Event types are derived from `discord-api-types` with camelCase keys, so no documented field is dropped. DM events have `guildId: null`. Checked against recorded real-Discord sessions (2026-11-29): 17 event types, including slash commands, nothing lost or changed.
- Cache stores: memory, Redis (node-redis or ioredis) and MongoDB, all on one conformance suite plus a parity test that replays the same events on each; `npm run test:stores` uses throwaway Docker containers, CI uses service containers. Default caches: guild, channel, role, member; user, message, audit log, ban and voice state are opt-in.
- Cache filling: `guildCreate` seeds channels, roles and members; members, users, message authors and interaction members are cached from events; every resource has `remember`/`forget`/`clear`.
- Quality: ESLint and Prettier clean, `npm audit` 0, tests against a fake Discord server, CI on Node 22, 24 and 26. TypeScript 6 (typescript-eslint does not support 7 yet).

## Next

1. Redis Cluster support for `clear(prefix)` (SCAN on every primary).
2. Record the events not yet seen on real Discord (reactions, DMs, threads, bans, invites, components and modals), run split mode, and add an e2e test.
   Decide whether to type `VOICE_CHANNEL_STATUS_UPDATE` and `VOICE_CHANNEL_START_TIME_UPDATE`.
3. Commit the rewrite, unify package versions (Changesets, lockstep), clean `lib/` before builds.
4. Commands follow-ups: component/modal router, collectors and paginators (next), autocomplete, context-menu commands; run hooks, cooldowns and HTTP interactions against real Discord.
5. More tests: forwarder limits, worker error responses, file uploads through the proxy.

## Open issues

- A batch is dropped about 2 s after the worker address stops answering.
- Possible duplicate sends through the REST proxy under long rate limits (to be tested).
- Mentions are blocked only on `message.send` and command replies.
- No single-flight or negative caching. Threads are not cached; `guildDelete` does not evict that guild's channels (TTL does).
- No session-resume persistence; no worker → gateway commands; HTTP interactions report shard 0.

## Later

Redis Streams or NATS behind the forwarder/dispatcher boundary, component router, collectors and pagination, command decorators, scheduler, multi-gateway scaling, Flantic migration.
