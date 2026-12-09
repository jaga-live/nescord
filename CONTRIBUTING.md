# Contributing to nescord

Thanks for helping. Bug reports, fixes, docs and new features are all welcome.

## Before you start

- For a bug, open an issue with what you ran, what you expected and what happened.
- For a feature or an API change, open an issue first so the design can be agreed before you write code.
- For a security problem, do not open an issue; see [SECURITY.md](./SECURITY.md).

## Setup

You need Node.js 22 or newer; `nvm use` picks the version in `.nvmrc`.

```bash
npm install
npm run build
npm test            # Redis and MongoDB tests are skipped
npm run test:stores # also runs them, against throwaway Docker containers on free ports
```

`examples/bot` runs the packages against a real bot; see [examples/README.md](./examples/README.md). Using an AI coding agent? Point it at [AGENTS.md](./AGENTS.md).

## Layout

| Folder | Package | What it does |
|---|---|---|
| `apps/ws` | `@nescord/ws` | Gateway connection and event forwarding |
| `apps/rest` | `@nescord/rest` | REST client and rate-limit proxy |
| `apps/core` | `@nescord/core` | `createBot`, event handling, cache, commands |

`rest` and `ws` never import `core`.

## Rules for a pull request

- A pre-commit hook (husky, installed by `npm install`) runs `npm run lint` and `npm test` and blocks the commit if either fails; fix lint with `npm run lint:fix`. Run `npm run test:stores` too when you touch a cache store. CI runs lint, every test (with Redis and MongoDB) and `npm audit`.
- Add or update a test for any behaviour you change.
- The same handlers must work in every role (`all`, `gateway`, `worker`, `rest`); don't make user code depend on the role.
- Workers hold no state: anything shared between replicas goes through a cache store. Keep caches and request bodies bounded.
- A new cache store must pass `runCacheStoreConformance`.
- Comment only where the code is not obvious.
- Update the guide in [`docs/`](./docs) for anything a user would notice. Docs describe what nescord does today; plans and ideas belong in an issue.
- `examples/bot` uses every feature once: add yours there and to the table in `examples/README.md`.
- Target the `development` branch.

## Licence

By contributing you agree that your work is licensed under [Apache-2.0](./LICENSE).
