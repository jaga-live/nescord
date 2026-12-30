# Waiting for answers

Pause a command until the user clicks a button, submits a modal or sends a message, with a plain `await`. The code after it runs once, and you get `null` when the time runs out.

## Buttons and select menus

```js
const { command } = require('@nescord/core');

module.exports = command({
  name: 'confirm',
  description: 'Ask for a yes or no',
  run: async (ctx) => {
    const wait = ctx.awaitComponent({ timeout: '30s' }); // start waiting before you reply

    await ctx.reply({
      content: 'Are you sure?',
      components: [{
        type: 1, // action row
        components: [
          { type: 2, style: 3, label: 'Yes', custom_id: wait.customId('yes') },
          { type: 2, style: 4, label: 'No', custom_id: wait.customId('no') },
        ],
      }],
    });

    const click = await wait;

    if (!click) {
      return ctx.editReply({ content: 'Timed out.', components: [] });
    }

    // Type 7 updates the message the button is on.
    await ctx.bot.respond(click, {
      type: 7,
      data: { content: click.data.customId === 'yes' ? 'Done.' : 'Cancelled.', components: [] },
    });
  },
});
```

- `wait.customId(name)` makes a custom id that leads back to this wait. Use it on every button or select menu the wait should get; `name` (up to 75 characters) tells them apart.
- The click comes back with `data.customId` set to that `name`. A select menu's choices are in `data.values`.
- Answer the click within 3 seconds with `bot.respond`: type 7 updates the message, type 4 sends a new one, type 6 just acknowledges it, type 9 opens a modal.

## Modals

```js
const submit = ctx.awaitModal({ timeout: '5m' });

await ctx.showModal({
  custom_id: submit.customId('feedback'),
  title: 'Feedback',
  components: [{
    type: 1,
    components: [{ type: 4, custom_id: 'text', label: 'What should we know?', style: 2 }],
  }],
});

const sent = await submit;

if (sent) {
  await ctx.bot.respond(sent, { type: 4, data: { content: 'Thanks!', flags: 64 } }); // 64 = only they see it
  console.log(sent.data.fields.text);
}
```

Input values are in `data.fields`, by the input's `custom_id`.

## The user's next message

```js
const answer = ctx.awaitMessage({ timeout: '30s' });

await ctx.reply('What is your favourite colour?');

const message = await answer;

return message ? `${message.content} is a fine colour.` : 'No answer? Maybe next time.';
```

Messages from bots never count.

## Who may answer

Inside a command, waits take the command's user (and, for messages, its channel). Change that with options:

| Option | For | Default in a command | Meaning |
|---|---|---|---|
| `timeout` | all | `'60s'` | how long to wait (`'30s'`, `'5m'` or ms) |
| `userId` | all | the command's user | only this user; `null` for anyone |
| `channelId` | messages | the command's channel | where to listen |
| `filter` | all | none | your own test, `(value) => boolean` (can be async) |

A click or submit that `userId` or `filter` turns down gets a private "This isn't for you." and the wait goes on. A message they turn down is ignored.

## Old buttons

A click on a wait that already ended, timed out, or was started before the bot restarted gets a private "This has expired. Run the command again." Users never see "This interaction failed".

Each wait makes its own custom ids. To keep a message going (a paginator, say), start a new wait for each round and send its ids with the update:

```js
let page = 0;
let wait = ctx.awaitComponent();

await ctx.reply({ content: pages[page], components: buttons(wait) });

for (let click = await wait; click; click = await wait) {
  page = (page + (click.data.customId === 'next' ? 1 : pages.length - 1)) % pages.length; // wraps around
  wait = ctx.awaitComponent();
  await ctx.bot.respond(click, { type: 7, data: { content: pages[page], components: buttons(wait) } });
}

function buttons(w) {
  return [{ type: 1, components: [
    { type: 2, style: 2, label: '◀', custom_id: w.customId('prev') },
    { type: 2, style: 2, label: '▶', custom_id: w.customId('next') },
  ] }];
}
```

## Outside commands

`bot.awaitComponent(options)`, `bot.awaitModal(options)` and `bot.awaitMessage({ channelId, ... })` work the same, without the command's defaults: anyone may answer unless you pass `userId`.

## Settings

```js
createBot({
  token,
  collectors: {
    client: redisClient,          // needed on workers, see below
    prefix: 'mybot:',             // Redis keys and channels; default 'nescord:'
    expired: 'This button is old. Run the command again.', // or (interaction) => ..., or null for silence
    denied: 'Only the person who ran the command can use this.',
    drain: '20s',                 // how long a stopping worker keeps open waits
  },
});
```

## With several workers

Pass a connected `redis` or `ioredis` client as `collectors.client`. The custom id names the worker that waits, so a click is sent straight to it, whichever worker Discord's event reached. Message waits are shared with every worker. A worker without `collectors.client` logs a warning on start and throws at the first wait.

When a worker stops (a deploy, scaling down), it stops taking new events and keeps its open waits for up to `collectors.drain` (default 20 seconds, inside Kubernetes' 30-second grace period) while clicks still reach it through Redis. Waits still open after that end with `null`, so the command can finish. In one process (`all`), `bot.stop()` ends them at once.

## Seeing these clicks in your own handlers

Your `interactionCreate` and `messageCreate` handlers still see every click, submit and message. nescord's custom ids end in `#nc.` plus the worker and wait id; `parseWaitId(customId)` returns `{ name, pod, id }` for them and `undefined` for your own ids, so you can skip them.

## Next

[HTTP interactions](./http-interactions.md): receive interactions on a URL instead of the gateway.
