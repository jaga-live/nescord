# Events

## Handling an event

```js
bot.on('guildMemberAdd', async (member, { shardId, shardCount }) => {
  await bot.messages.send(welcomeChannelId, `Welcome, ${member.user.username}!`);
});
```

- The first argument is the event's data, the second says which shard it came from.
- The cache is updated before your handlers run, so a handler already sees the new state.
- Handlers start as soon as an event arrives. A slow handler never holds up other events, and two events for the same server can run at the same time.
- A handler that throws is logged; the bot keeps running.
- `bot.off(event, handler)` removes a handler. Names are strings, or `EventType.GuildMemberAdd` and so on.

## All events

| Area | Events |
|---|---|
| Messages | `messageCreate`, `messageUpdate`, `messageDelete`, `messageDeleteBulk`, `messageReactionAdd`, `messageReactionRemove`, `messageReactionRemoveAll`, `messageReactionRemoveEmoji`, `messagePollVoteAdd`, `messagePollVoteRemove`, `typingStart`, `channelPinsUpdate` |
| Members | `guildMemberAdd`, `guildMemberUpdate`, `guildMemberRemove`, `guildMembersChunk`, `presenceUpdate`, `userUpdate` |
| Servers | `guildCreate`, `guildUpdate`, `guildDelete`, `guildEmojisUpdate`, `guildStickersUpdate`, `guildAuditLogEntryCreate`, `guildBanAdd`, `guildBanRemove` |
| Channels and threads | `channelCreate`, `channelUpdate`, `channelDelete`, `threadCreate`, `threadUpdate`, `threadDelete`, `threadListSync`, `threadMemberUpdate`, `threadMembersUpdate`, `webhooksUpdate` |
| Roles | `roleCreate`, `roleUpdate`, `roleDelete` |
| Voice | `voiceStateUpdate`, `voiceServerUpdate` |
| Invites | `inviteCreate`, `inviteDelete` |
| Scheduled events | `guildScheduledEventCreate`, `guildScheduledEventUpdate`, `guildScheduledEventDelete`, `guildScheduledEventUserAdd`, `guildScheduledEventUserRemove` |
| Auto moderation | `autoModerationRuleCreate`, `autoModerationRuleUpdate`, `autoModerationRuleDelete`, `autoModerationActionExecution` |
| Monetization | `entitlementCreate`, `entitlementUpdate`, `entitlementDelete` |
| Interactions | `interactionCreate` (commands, buttons, select menus, modals, autocomplete) |
| Connection | `ready`, `resumed` |
| Anything else | `raw` |

## Event data

Every event is Discord's payload with camelCase keys, and its type comes from `discord-api-types`: `channel_id` is `channelId`, `referenced_message.edited_timestamp` is `referencedMessage.editedTimestamp`. A field Discord leaves out stays out. Your editor shows every field with Discord's documentation.

nescord adds a few fields so you don't have to look them up:

| Data | Added |
|---|---|
| anything that can happen in a DM | `guildId: null` in DMs |
| member | `guildId`, `id` (the user's id), `user` always filled in |
| message | `authorId`, `member` (a full member, or `null`) |
| role, thread, voice state, presence, ban, audit log entry | `guildId` |
| presence | `userId` |
| channel | `guildId` (`null` for a DM channel) |
| audit log entry | `createdAt` |
| ban | `reason: null` |
| interaction | `user` (in servers and DMs), `channelId`, `data.fields` (modal inputs by custom id); `data.options`, `data.values` and `data.resolved` are always there |
| `ready` | `shardId`, `shardCount` |
| `guildCreate`, `guildUpdate` | lists are empty arrays rather than missing |

Channel and interaction data are one object each: fields that only some channel or interaction types have are optional.

## Choosing which events you get

By default the bot gets every event. List the ones you handle to save work, which matters most in split mode, where every event crosses the network:

```js
const { createBot, EventType } = require('@nescord/core');

createBot({
  token,
  events: [EventType.GuildMemberAdd, EventType.MessageCreate],
});
```

Some events are always added:

- the events that keep your cached resources fresh (`CACHE_EVENTS`, see [Cache](./cache.md#how-the-cache-stays-fresh));
- `interactionCreate` and `messageCreate` when you use commands.

## The `raw` event

`raw` gets every packet as Discord sent it: `{ type: 'MESSAGE_CREATE', data, shardId }`. Use it for dispatches nescord has no event for. With an `events` list, add `EventType.Raw` to it to receive those.

## Intents

Intents tell Discord which events to send at all. nescord asks for these by default (`DEFAULT_INTENTS`): `Guilds`, `GuildMembers`, `GuildModeration`, `GuildInvites`, `GuildVoiceStates`, `GuildMessages`, `GuildMessageReactions` and `MessageContent`. `GuildMembers` and `MessageContent` are privileged: turn them on in the developer portal, or Discord refuses the connection (nescord logs which switch to turn on).

`intents` replaces the defaults:

```js
const { createBot, DEFAULT_INTENTS, GatewayIntentBits } = require('@nescord/core');

// The defaults plus DMs and presences
createBot({ token, intents: DEFAULT_INTENTS | GatewayIntentBits.DirectMessages | GatewayIntentBits.GuildPresences });

// Only what a slash-command bot needs
createBot({ token, intents: [GatewayIntentBits.Guilds] });
```

Auto moderation, polls, scheduled events, emoji and sticker updates, presences, typing and DMs each need their intent added.

## Shards and presence

```js
createBot({
  token,
  gateway: {
    shardCount: 4,          // default: what Discord recommends
    shardIds: [0, 1],       // this process runs these shards
    shardsPerWorker: 2,     // run shards in worker threads
    presence: { status: 'online', activities: [{ name: '/help', type: 0 }] }, // 0 = "Playing"
  },
});
```

Every handler gets the event's shard as `{ shardId, shardCount }`; commands have `ctx.shardId` and `ctx.shardCount`.

## Next

[Resources and REST](./resources.md): read and change servers, members, messages and more.
