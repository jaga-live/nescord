# @nescord/ws

Discord gateway connection and event forwarding for [nescord](../../README.md). Most bots use it through `@nescord/core`.

- `Gateway`: connects shards with `@discordjs/ws` (optionally in worker threads via `shardsPerWorker`) and hands each dispatch to a callback.
- `HttpForwarder`: sends packets to the worker URL in batches, with retries, exponential backoff, a capped buffer and a shared secret.
- `toEvent(packet)`: maps a dispatch to its typed camelCase DTO (`GuildMessageDto`, `GuildMemberDto`, ...).

```js
const { Gateway, HttpForwarder } = require('@nescord/ws');

const forwarder = new HttpForwarder({ url: 'http://workers:3000/events', secret: process.env.NESCORD_SECRET });
const gateway = new Gateway({ token: process.env.DISCORD_BOT_TOKEN }, (packet) => forwarder.push(packet));
gateway.connect();
```
