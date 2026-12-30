# @nescord/rest

Discord REST client and rate-limit proxy for [nescord](https://github.com/jaga-live/nescord#readme), built on `@discordjs/rest`.

- `RestClient`: typed services (`message`, `member`, `channel`, `role`, `ban`, `guild`, `user`, `interaction`, `emoji`, `webhook`, `applicationCommand`) plus `request(method, route, options)` for any endpoint. Set `proxyUrl` to send calls through a `RestProxy`.
- `RestProxy`: HTTP server in front of Discord. Run one so every bot process shares the same rate-limit buckets. Clients that use it don't retry on their own (the proxy does), so a slow request is never sent twice.
- `route`: builds a path from ids, `` route`/channels/${id}/messages` ``, and throws when a value isn't a single path segment. Every service uses it.

```js
const { RestClient, RestProxy } = require('@nescord/rest');

const secret = process.env.NESCORD_SECRET;

await new RestProxy({ port: 8080, token: process.env.DISCORD_BOT_TOKEN, secret }).listen();

const rest = new RestClient({ token: process.env.DISCORD_BOT_TOKEN, proxyUrl: 'http://localhost:8080', proxySecret: secret });
await rest.message.send(channelId, { content: 'hello' });
```

`message.send` blocks mentions unless the body sets `allowed_mentions`. Errors are `DiscordAPIError` (with `status` and `code`) or `HTTPError`.

Give the proxy a `secret`: it holds the bot token, so without one anyone who can reach its port can act as the bot. Request bodies above `maxBodyBytes` (50 MB by default) are rejected with 413.
