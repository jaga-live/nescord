# AGENTS.md

Rules for AI coding agents working in this repository. People follow the same rules, in short, in [CONTRIBUTING.md](./CONTRIBUTING.md).

## What nescord is

npm packages for Discord bots that run as one process or as separate gateway, worker and REST services, with the same user code. Read [README.md](./README.md) and the guides in [`docs/`](./docs) before changing behaviour: they describe how every feature works today.

## Layout

| Path | What it is |
|---|---|
| `apps/ws` | `@nescord/ws`: gateway connection (`gateway.ts`), event forwarding (`forwarder.ts`), event types and mapping (`events.ts`, `dto/`) |
| `apps/rest` | `@nescord/rest`: REST client (`rest-client.ts`), services (`services/`), rate-limit proxy (`rest-proxy.ts`) |
| `apps/core` | `@nescord/core`: `createBot` (`bot.ts`), dispatcher, event server, resources, cache and stores, commands, collectors, HTTP interactions |
| `examples/bot` | a complete bot that uses every feature once |
| `docs/` | user guides |
| `scripts/` | `test-stores.mjs` (throwaway Redis and MongoDB in Docker) |

The three packages are versioned and released together. `rest` and `ws` never import `core`. `lib/` folders are build output: never edit them.

## Commands

```bash
npm install
npm run build          # all packages
npm test               # builds, then runs every test; Redis and MongoDB tests are skipped
npm run test:stores    # every test against throwaway Redis and MongoDB (needs Docker)
npm run lint:fix       # ESLint and Prettier
npm audit              # must report 0 vulnerabilities
```

Tests use `node:test` and run from the built `lib/` folders, so always go through `npm test` (or build first).

## Design rules

Don't change these without an issue that agrees on it first:

- **Same code in every role.** Handlers and commands must work unchanged in `all`, `gateway`, `worker` and `rest`. Never make user code depend on the role.
- **Workers are stateless replicas** behind one address (`split.workerUrl`). Anything shared between replicas goes through a cache store or Redis. The user's load balancer decides scaling.
- **No event queue.** Every event's handlers start when it arrives, after the cache update for that event. There is no per-guild queue and no limit on pending events.
- **HTTP between services.** No gRPC or proto files.
- **The `CacheStore` contract is fixed.** Every store must pass `runCacheStoreConformance`.
- **Bounded memory.** Caches, buffers, maps and request bodies all have a limit or an expiry.
- **Never crash the process from the background.** A failure in Redis, the network or a user's filter is logged; awaiting code gets `null` or a clear error, never an unhandled rejection.
- **Ids in REST paths go through `route`**, so a crafted id can't change the endpoint.
- **Discord's own types.** Event and resource types derive from `discord-api-types`; don't hand-copy field lists.

## Code

- TypeScript, Node.js 22 or newer.
- Comments only where the code is not obvious. Public APIs get a short JSDoc that says what it does and its defaults.
- Plain, descriptive names. Small functions over clever ones.
- Dependency ranges use `^`. Add a dependency only when it removes real work, and keep `npm audit` at 0.

## Tests

- Every behaviour change comes with a new or updated test.
- Tests talk to a fake Discord HTTP server (see `apps/core/src/bot.test.ts` and `commands/commands.test.ts`), never to real Discord.
- Code that touches a cache store or Redis also needs the Redis/MongoDB tests: they run with `REDIS_URL` and `MONGO_URL` set, or through `npm run test:stores`.

## Docs and example

- `docs/` describes what nescord does today. No roadmaps, "coming soon" or internal plans in the repository; those belong in issues.
- When behaviour a user would notice changes, update the matching guide and, if it is a new feature, `README.md`'s overview.
- Write short, plain sentences and real, runnable examples. Check every option name and default against the code.
- Package READMEs (`apps/*/README.md`) are shown on npm: link with absolute GitHub URLs.
- `examples/bot` uses every feature once. Add a new feature there and to the table in `examples/README.md`.

## Before you finish

1. `npm run lint:fix`
2. `npm test` passes (and `npm run test:stores` when stores or Redis code changed)
3. `npm audit` reports 0
4. Docs and the example match the change

## Never

- Commit secrets: bot tokens, `NESCORD_SECRET`, `.env` files.
- Push, publish to npm or open releases unless you were asked to.
- Weaken a check that protects users (secrets, signatures, size limits, `route`) to make a test pass.
