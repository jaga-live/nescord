# Split mode

One process is enough for most bots. When yours outgrows it, run the same code as separate services and add workers as you need them. Your handlers and commands don't change.

## Roles

`NESCORD_ROLE` (or the `role` option) picks what a process runs:

| Role | Runs | How many |
|---|---|---|
| `all` (default) | everything in one process | one |
| `gateway` | the Discord gateway connection; sends events to the workers | one |
| `worker` | your handlers and commands | as many as you need |
| `rest` | a REST proxy that holds Discord's rate limits for every worker | one |

```
Discord gateway ──► gateway ──HTTP POST /events──► workers ──HTTP──► rest ──► Discord REST
```

## Settings

```js
createBot({
  token: process.env.DISCORD_BOT_TOKEN,
  split: {
    workerUrl: process.env.WORKER_URL, // gateway: e.g. http://workers:3000/events (your load balancer)
    workerPort: 3000,                  // worker: port for events (default 3000)
    restUrl: process.env.REST_URL,     // worker: e.g. http://rest:8080 (omit to call Discord directly)
    restPort: 8080,                    // rest: port of the proxy (default 8080)
    secret: process.env.NESCORD_SECRET, // every role but all
  },
});
```

Then start the same program three ways:

```bash
NESCORD_ROLE=rest    node index.js
NESCORD_ROLE=worker  node index.js   # as many replicas as you like
NESCORD_ROLE=gateway node index.js
```

The [example bot](../examples/README.md) does exactly this locally with `npm run start:split`.

## Moving from one process

1. **A shared secret.** Set `NESCORD_SECRET` (a long random value) on every service. The `gateway`, `worker` and `rest` roles refuse to start without it, and workers and the proxy reject calls that don't carry it.
2. **A shared cache.** Set `cache.store` to `redis({ client })` or `mongo({ db })` (see [Cache](./cache.md#stores-memory-redis-mongodb)). Workers refuse to start with the in-memory store, because each replica would keep its own copy. Cooldowns are counted in the same store.
3. **Redis for waits.** If you use `awaitComponent`, `awaitModal` or `awaitMessage`, pass a Redis client as `collectors.client` (see [Waiting for answers](./waiting-for-answers.md#with-several-workers)).
4. **One address for the workers.** Put your load balancer or service in front of the workers and give its address to the gateway as `workerUrl`.

Slash command registration needs nothing: only the process running shard 0 (`all` or `gateway`) registers commands, so replicas never do it twice.

## Workers

- Workers keep no state of their own, so any replica can take any event; your load balancer decides how many run.
- Every event's handlers start as soon as it arrives, after the cache update for that event. There is no queue: a slow handler never holds up other events.
- `GET /health` on the worker port answers `{ "pending": <events still being handled> }`, for readiness checks.

## From the gateway to the workers

The gateway sends events in batches over HTTP:

- A batch holds at most 100 events and 1 MB (workers accept up to 5 MB). A batch a worker refuses as too large is split until it fits.
- A failed batch is retried 4 times, 0.2 s up to 2 s apart, then dropped and counted.
- While workers are unreachable the gateway buffers up to 20,000 events or 128 MB, dropping the oldest first, so it can't run out of memory.

Change these under `split.forwarder`: `batchSize`, `maxBatchBytes`, `concurrency` (8 requests at once), `retries`, `retryDelay`, `maxRetryDelay`, `timeout`, `maxQueue`, `maxQueueBytes`.

## The REST proxy

Discord's rate limits are per bot, but a REST client only knows about its own requests. The `rest` role runs one proxy that every worker sends its Discord calls through, so they share one set of limits.

- The proxy retries failed requests against Discord; workers don't retry on their own, so a slow request is never sent twice. A worker waits up to 60 s for an answer.
- If a worker gives up on a request that hasn't reached Discord yet, the proxy drops it.
- The proxy holds the bot token: keep its port private.

## Deploys and restarts

On `SIGTERM`, call `bot.stop()`. A worker then:

1. stops taking new events (the load balancer sends them to other replicas);
2. keeps its open waits for up to `collectors.drain` (default 20 s) while clicks still reach it through Redis;
3. ends the waits still open with `null`;
4. waits for running handlers and commands to finish.

Old buttons whose wait is gone get a private "This has expired" answer, never "This interaction failed".

## Security

- Keep the worker and proxy ports on a private network; only your own services should reach them.
- Calls between services are plain HTTP. If they cross a network you don't trust, put them behind TLS (a service mesh or a reverse proxy).
- More in [SECURITY.md](../SECURITY.md).
