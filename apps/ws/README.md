# @nescord/ws

The Discord gateway connection and event forwarding, built on `@discordjs/ws`. It is part of [nescord](https://github.com/jaga-live/nescord#readme).

Most bots should use [`@nescord/core`](https://github.com/jaga-live/nescord/blob/main/apps/core/README.md), which includes this package and adds event handlers, a cache and commands. Install this one on its own to build your own event pipeline.

## Install

You need Node.js 22 or newer.

```bash
npm install @nescord/ws
```

## Listen to the gateway

Turn on **Server Members Intent** and **Message Content Intent** for your bot in the [developer portal](https://discord.com/developers/applications), then save this as `listen.js`:

```js
const { Gateway, toEvent } = require('@nescord/ws');

const gateway = new Gateway({ token: process.env.DISCORD_BOT_TOKEN }, (packet) => {
  const event = toEvent(packet);

  if (event?.type === 'messageCreate') {
    console.log(event.data.content);
  }
});

gateway.connect().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
```

```bash
DISCORD_BOT_TOKEN=your-token node listen.js
```

`toEvent(packet)` returns `{ type, data }`, or `undefined` for a dispatch it does not map. `data` is Discord's payload with camelCase keys. In TypeScript it is `unknown`, so cast it by type, for example `event.data as EventMap['messageCreate']`; those types come from [`discord-api-types`](https://github.com/discordjs/discord-api-types). [Events](https://github.com/jaga-live/nescord/blob/main/docs/events.md) lists every event.

## Forward events to workers

`HttpForwarder` sends packets over HTTP to the service that handles them:

```js
const { Gateway, HttpForwarder } = require('@nescord/ws');

const forwarder = new HttpForwarder({
  url: 'http://localhost:3000/events',
  secret: process.env.NESCORD_SECRET,
});

const gateway = new Gateway({ token: process.env.DISCORD_BOT_TOKEN }, (packet) =>
  forwarder.push(packet),
);

gateway.connect().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
```

The receiver is normally a `@nescord/core` bot started with `NESCORD_ROLE=worker` and the same secret. Your own server works too: accept `POST` with `{ "packets": [...] }`, check `Authorization: Bearer <secret>` and answer with a 2xx status.

On shutdown, call `await gateway.destroy()` and then `await forwarder.flush()`.

## Gateway options

| Option | What it sets | Default |
|---|---|---|
| `token` | Your bot token | required |
| `intents` | A bitfield or a list of intent bits | `DEFAULT_INTENTS` (includes Server Members and Message Content) |
| `events` | Pass on only these events (`EventType` values) | every event |
| `shardCount` | Total shards | Discord's recommendation |
| `shardIds` | Shards this process runs | all of them |
| `shardsPerWorker` | Run shards in worker threads | main thread |
| `presence` | Status and activity | none |
| `logger` | Your own logger | JSON lines on stdout and stderr |

## Forwarder options

| Option | What it sets | Default |
|---|---|---|
| `url` | Where to send batches | required |
| `secret` | Sent as a bearer token | none |
| `concurrency` | Requests in flight | 8 |
| `batchSize`, `maxBatchBytes` | Size of one batch | 100 packets, 1 MB |
| `retries`, `retryDelay`, `maxRetryDelay` | Retries, delay doubling each time (ms) | 4, 200, 2000 |
| `timeout` | One request's timeout in ms | 10000 |
| `maxQueue`, `maxQueueBytes` | Buffer while the receiver is slow; the oldest are dropped beyond it | 20,000 packets, 128 MB |
| `logger` | Your own logger | JSON lines on stdout and stderr |

A batch that still fails after the retries is dropped. `forwarder.stats()` returns how many packets were `sent`, `dropped` and are `queued`.

## License

Apache-2.0
