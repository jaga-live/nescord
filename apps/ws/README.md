# @nescord/ws

Discord gateway connection and event forwarding for [nescord](https://github.com/jaga-live/nescord#readme). Most bots use it through `@nescord/core`.

- `Gateway`: connects shards with `@discordjs/ws` (optionally in worker threads via `shardsPerWorker`) and hands each dispatch to a callback.
- `HttpForwarder`: sends packets to the worker URL in batches limited by count and size, with retries, exponential backoff, a capped buffer and a shared secret.
- `toEvent(packet)`: maps a dispatch to its typed event (`GuildMessageDto`, `GuildMemberDto`, ...).
- Event data is Discord's payload with camelCase keys, typed from [`discord-api-types`](https://github.com/discordjs/discord-api-types). See [Events](https://github.com/jaga-live/nescord/blob/main/docs/events.md).

```js
const { Gateway, HttpForwarder } = require('@nescord/ws');

const forwarder = new HttpForwarder({ url: 'http://workers:3000/events', secret: process.env.NESCORD_SECRET });
const gateway = new Gateway({ token: process.env.DISCORD_BOT_TOKEN }, (packet) => forwarder.push(packet));
gateway.connect();
```
