# nescord roadmap

Status: pre-1.0 rewrite (2026-11-11). The Nescord vault (`wiki/concepts/roadmap`, `decisions`, `architecture`, `cache`) holds the detailed, always-current version of this page.

## Where it stands

- Packages: `@nescord/ws` (gateway and HTTP event forwarder), `@nescord/rest` (typed client and rate-limit proxy), `@nescord/core` (`createBot`, dispatcher, event server, resources, cache). Released together.
- One codebase runs as `all`, or as split `gateway`, `worker` and `rest` roles, chosen by `role` or `NESCORD_ROLE`. The gateway sends batched HTTP to one worker address (`split.workerUrl`, your load balancer), with retry, exponential backoff and a required shared secret (also checked by the REST proxy). Workers handle each event as it arrives; there is no per-guild queue.
- Cache: one store per resource (guild, channel, role, member, user, message) with its own `ttl` and `max`; memory store done.
- Commands: one typed definition per file serves slash and text commands, loaded from a folder (`commands.path`); slash registration via `NESCORD_COMMANDS_SYNC` (default off), only from the shard-0 process and only on change. See `docs/COMMANDS.md`.
- Events: 60 typed camelCase events, including interactions, threads, scheduled events, auto moderation, entitlements and poll votes; other dispatches are available through `raw`. DM events have `guildId: null`.
- Cache stores: memory, Redis (node-redis or ioredis) and MongoDB, all on one conformance suite plus a parity test that replays the same events on each; `npm run test:stores` uses throwaway Docker containers, CI uses service containers. Default caches: guild, channel, role, member; user, message, audit log, ban and voice state are opt-in.
- Cache filling: `guildCreate` seeds channels, roles and members; members, users, message authors and interaction members are cached from events; every resource has `remember`/`forget`/`clear`.
- Quality: ESLint and Prettier clean, `npm audit` 0, 89 core tests against a fake Discord server plus 12 ws tests, CI on Node 22, 24 and 26. TypeScript 6 (typescript-eslint does not support 7 yet).

## Next

1. Redis Cluster support for `clear(prefix)` (SCAN on every primary).
2. Run against real Discord (monolith and split) and add an e2e test.
3. Commit the rewrite, unify package versions (Changesets, lockstep), clean `lib/` before builds.
4. Commands follow-ups: autocomplete, context-menu commands, cooldowns (through a store), run against real Discord.
5. More tests: forwarder limits, worker error responses, file uploads through the proxy.

## Open issues

- A batch is dropped about 2 s after the worker address stops answering.
- Possible duplicate sends through the REST proxy under long rate limits (to be tested).
- Mentions are blocked only on `message.send` and command replies.
- No single-flight or negative caching. Threads are not cached; `guildDelete` does not evict that guild's channels (TTL does).
- No session-resume persistence; no worker → gateway commands; no HTTP interactions endpoint; no metrics hooks.

## Later

Redis Streams or NATS behind the forwarder/dispatcher boundary, interactions router, permissions helpers, collectors and pagination, command decorators, scheduler, multi-gateway scaling, Flantic migration.
