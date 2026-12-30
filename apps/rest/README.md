# @nescord/rest

A typed Discord REST client and a rate-limit proxy, built on `@discordjs/rest`. It is part of [nescord](https://github.com/jaga-live/nescord#readme).

Using [`@nescord/core`](https://github.com/jaga-live/nescord/blob/main/apps/core/README.md)? You already have this package: the client is `bot.rest`. Install it on its own when you only need to call Discord, for example from a web dashboard or a script.

## Install

You need Node.js 22 or newer.

```bash
npm install @nescord/rest
```

## Call Discord

Save this as `send.js`:

```js
const { RestClient } = require('@nescord/rest');

const rest = new RestClient({ token: process.env.DISCORD_BOT_TOKEN });

async function main() {
  await rest.message.send(process.env.CHANNEL_ID, { content: 'hello' });

  // Any endpoint without a typed method:
  const me = await rest.request('GET', '/users/@me');
  console.log(me.username);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
```

```bash
DISCORD_BOT_TOKEN=your-token CHANNEL_ID=123456789012345678 node send.js
```

The client waits out rate limits for you. Bodies and results use Discord's own snake_case field names.

`message.send` blocks all mentions unless the body sets `allowed_mentions`.

## Services

| Service | Methods |
|---|---|
| `rest.message` | `send`, `get`, `list`, `edit`, `delete`, `bulkDelete`, `react`, `unreact`, `pin`, `unpin`, `crosspost` |
| `rest.member` | `get`, `list`, `search`, `update`, `kick`, `timeout`, `addRole`, `removeRole` |
| `rest.channel` | `get`, `list`, `create`, `edit`, `delete`, `setPermission`, `deletePermission` |
| `rest.role` | `list`, `create`, `edit`, `delete` |
| `rest.ban` | `list`, `get`, `add`, `remove` |
| `rest.guild` | `get`, `edit`, `leave`, `getAuditLogs`, `getInvites`, `getVanityUrl`, `getVoiceState`, `setIncidentActions` |
| `rest.user` | `get`, `getCurrent`, `updateCurrent`, `openDM`, `sendDM` |
| `rest.interaction` | `createResponse`, `getOriginalResponse`, `editOriginalResponse`, `deleteOriginalResponse`, `sendFollowup`, `editFollowup`, `deleteFollowup` |
| `rest.emoji` | `list`, `get`, `create`, `edit`, `delete` |
| `rest.webhook` | `listForChannel`, `listForGuild`, `get`, `create`, `delete` |
| `rest.applicationCommand` | `listGlobal`, `createGlobal`, `deleteGlobal`, `bulkOverwriteGlobal`, `listGuild`, `createGuild`, `updateGuild`, `deleteGuild`, `bulkOverwriteGuild` |

A failed call throws `DiscordAPIError` (with `status` and `code`) or `HTTPError`, both exported here.

## Share rate limits with the proxy

Discord's rate limits are per bot, but each process only sees its own requests. Run one `RestProxy` and point every process at it.

```js
// proxy.js
const { RestProxy } = require('@nescord/rest');

const proxy = new RestProxy({
  port: 8080,
  token: process.env.DISCORD_BOT_TOKEN,
  secret: process.env.NESCORD_SECRET,
});

proxy.listen();
```

```js
// in every other process
const { RestClient } = require('@nescord/rest');

const rest = new RestClient({
  token: process.env.DISCORD_BOT_TOKEN,
  proxyUrl: 'http://localhost:8080',
  proxySecret: process.env.NESCORD_SECRET,
});
```

**Give the proxy a `secret` and keep its port private.** It holds the bot token, so without a secret anyone who can reach the port can act as the bot.

A client that uses the proxy does not retry on its own (the proxy does), so a slow request is never sent twice.

## Options

| `RestClient` | What it sets | Default |
|---|---|---|
| `token` | Your bot token | required |
| `proxyUrl` | Address of a `RestProxy` | call Discord directly |
| `proxySecret` | The proxy's `secret` | none |
| `timeout` | Request timeout in ms | 15000, or 60000 through a proxy |
| `discord` | Extra `@discordjs/rest` options | none |

| `RestProxy` | What it sets | Default |
|---|---|---|
| `port`, `host` | Where it listens | 8080, `0.0.0.0` |
| `token` | Token used for every request | forwards each caller's `Authorization` header |
| `secret` | Callers must send it | no check |
| `maxBodyBytes` | Larger request bodies get a 413 | 50 MB |
| `discord` | Extra `@discordjs/rest` options | none |
| `logger` | Your own logger | JSON lines on stdout and stderr |

## Safe paths

The typed services check every id before putting it in a URL. Do the same with your own paths by using `route`, which throws when a value is not a single path segment:

```js
const { route } = require('@nescord/rest');

await rest.request('GET', route`/channels/${channelId}/messages/${messageId}`);
```

## License

Apache-2.0
