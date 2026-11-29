# @nescord/ws

Discord gateway connection and event forwarding for [nescord](../../README.md). Most bots use it through `@nescord/core`.

- `Gateway`: connects shards with `@discordjs/ws` (optionally in worker threads via `shardsPerWorker`) and hands each dispatch to a callback.
- `HttpForwarder`: sends packets to the worker URL in batches, with retries, exponential backoff, a capped buffer and a shared secret.
- `toEvent(packet)`: maps a dispatch to its typed event (`GuildMessageDto`, `GuildMemberDto`, ...).
- Event data is Discord's payload with camelCase keys, typed from [`discord-api-types`](https://github.com/discordjs/discord-api-types). See [Event data](#event-data).

```js
const { Gateway, HttpForwarder } = require('@nescord/ws');

const forwarder = new HttpForwarder({ url: 'http://workers:3000/events', secret: process.env.NESCORD_SECRET });
const gateway = new Gateway({ token: process.env.DISCORD_BOT_TOKEN }, (packet) => forwarder.push(packet));
gateway.connect();
```

## Event data

Every event is Discord's payload with camelCase keys, and its type is derived from `discord-api-types`: `channel_id` is `channelId`, `referenced_message.edited_timestamp` is `referencedMessage.editedTimestamp`. A field Discord leaves out is left out; Discord's internal client fields are not copied. The `raw` event gives the untouched payload.

nescord adds a few fields:

| Type | Added |
|---|---|
| any DM-capable event | `guildId: null` in DMs |
| member | `guildId`, `id` (the user id), `user` filled in |
| message | `authorId`, `member` as a full member or `null` |
| role, thread, voice state, presence, ban, audit log entry | `guildId` |
| presence | `userId` |
| channel | `guildId` (`null` for a DM channel) |
| audit log entry | `createdAt` |
| ban | `reason: null` on events |
| interaction | `user`, `channelId`, `data.fields`; `data.options`, `data.values` and `data.resolved` are always there |
| `ready` | `shardId`, `shardCount` |
| `guildCreate`, `guildUpdate` | their lists are empty arrays rather than missing |

Channel and interaction data are unions in `discord-api-types`; here they are one object, with the fields only some types have marked optional.
