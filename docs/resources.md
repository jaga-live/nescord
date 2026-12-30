# Resources and REST

Resources are how you read and change Discord data: `bot.guilds`, `bot.members`, `bot.messages` and so on. Reads come from the [cache](./cache.md) first and ask Discord only on a miss; changes call Discord and write the result back to the cache.

```js
const member = await bot.members.get(guildId, userId);  // cache first
await bot.members.timeout(guildId, userId, 60);         // Discord, then the cache
await bot.messages.send(channelId, 'Done!');
```

## What each resource does

| Resource | Read | Change |
|---|---|---|
| `bot.guilds` | `get`, `count` | `edit`, `leave` |
| `bot.channels` | `get`, `list` | `create`, `edit`, `delete` |
| `bot.roles` | `list`, `get` | `create`, `edit`, `delete` |
| `bot.members` | `get`, `list`, `search` | `edit`, `timeout`, `addRole`, `removeRole`, `kick`, `ban`, `unban` |
| `bot.users` | `get`, `me` | `dm` |
| `bot.messages` | `get`, `list` | `send`, `reply`, `edit`, `delete`, `react` |
| `bot.auditLogs` | `get` (cache only), `list` | |
| `bot.bans` | `get`, `list` | `add`, `remove` |
| `bot.voiceStates` | `get` | |

Every method has a description in your editor.

## Reading

- `get(...)` returns the cached value, or asks Discord and caches the answer. A 404 resolves to `null`.
- `get(..., { force: true })` skips the cache (the answer is still cached).
- `get(..., { cacheOnly: true })` never calls Discord and resolves `null` on a miss.
- Lists (`channels.list`, `members.list`, `members.search`, `messages.list`) always ask Discord and cache each item.
- `bot.users.me()` is the bot's own user, kept in memory.
- `bot.guilds.count()` is how many servers the bot is in, across every shard and worker (Discord's approximate count, one REST call).

## Changing

Changes call Discord, then update the cache, so the next read sees them. Messages never ping anyone unless you set `allowed_mentions`:

```js
await bot.messages.send(channelId, {
  content: `<@${userId}> your ticket is ready`,
  allowed_mentions: { users: [userId] },
});
```

Bodies are Discord's own JSON (`content`, `embeds`, `components`, `allowed_mentions`, ...). Files go in a third argument: `bot.messages.send(channelId, body, [{ name: 'log.txt', data: buffer }])`.

## Anything else: `bot.rest`

`bot.rest` is the typed Discord REST client the resources use. It does not touch the cache.

```js
await bot.rest.channel.edit(channelId, { topic: 'New topic' });
const webhooks = await bot.rest.webhook.listForChannel(channelId);
```

It has `message`, `member`, `channel`, `role`, `ban`, `guild`, `user`, `interaction`, `emoji`, `webhook` and `applicationCommand`, returning `discord-api-types` objects. For an endpoint none of them covers, use `request`:

```js
const { route } = require('@nescord/core');

await bot.rest.request('PUT', route`/guilds/${guildId}/members/${userId}/roles/${roleId}`, {
  reason: 'Verified',
});
```

`request(method, path, { body, files, reason, query })`. Build paths with the `route` tag: each value must be one path segment, so an id like `../members/1` throws instead of reaching another endpoint. Every built-in service does the same.

## Errors and rate limits

A call Discord refuses throws `DiscordAPIError` with `status` and Discord's `code`:

```js
const { DiscordAPIError } = require('@nescord/core');

try {
  await bot.members.kick(guildId, userId);
} catch (err) {
  if (err instanceof DiscordAPIError && err.code === 50013) {
    // Missing Permissions
  }
}
```

Rate limits are handled for you: requests wait in a queue per route and 429s are retried. In split mode, one REST proxy holds the limits for every worker (see [Split mode](./split-mode.md#the-rest-proxy)).

## Next

[Cache](./cache.md): what is cached, for how long, and where.
