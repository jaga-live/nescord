# HTTP interactions

Discord can send interactions (slash commands, buttons, modals, autocomplete) to a URL instead of over the gateway. Set the portal's **Interactions Endpoint URL** to your bot and turn it on:

```js
createBot({
  token,
  interactions: {}, // reads DISCORD_PUBLIC_KEY, the app's public key from the portal
});
```

| Option | Default | Meaning |
|---|---|---|
| `publicKey` | `DISCORD_PUBLIC_KEY` | your app's public key; every request's signature is checked with it |
| `path` | `/interactions` | the path Discord posts to |
| `port` | `3000` | port for the `all` role; workers serve the path on their own port, next to `/events` |
| `deferAfter` | `2500` | ms before nescord acknowledges an interaction for you (must stay under 3000) |

Interactions then reach the same `interactionCreate` handlers, commands and waits. Your code doesn't change.

## Answering

The first answer goes straight back in Discord's HTTP request, so there's no extra call. `ctx.reply` does this inside commands; elsewhere use `bot.respond(interaction, body)`, which works the same over HTTP and the gateway.

Discord fails an interaction that isn't answered within 3 seconds. If nothing answered within `deferAfter`, nescord acknowledges it for you:

| Interaction | nescord's acknowledgement | A later answer |
|---|---|---|
| command, or a modal opened by a command | a private "thinking…" | edits that private response |
| button, select menu, or a modal opened by one | the message stays as it is | type 7 edits the message; type 4 becomes a follow-up |
| autocomplete | no choices | too late: `bot.respond` throws |

The command case is private because an acknowledgement can't change visibility later, and an answer meant only for the user must never become public. So if a command answers slowly and its answer should be public, set `defer: true` on it: the "thinking…" is then public from the start.

A modal can't be opened after the acknowledgement either (`bot.respond` throws), so show it right away.

## Security

- Every request's Ed25519 signature is checked against your public key.
- Requests signed more than 5 minutes from the server's clock are refused, and so is an interaction id seen before, so a captured request can't be replayed.

## In split mode

Workers serve the interactions path on `split.workerPort`, so the load balancer in front of them can send Discord's requests straight to the workers. When a click reaches one worker but the command waiting for it runs on another, the first answer still goes back through the worker holding Discord's request (over Redis, see [Waiting for answers](./waiting-for-answers.md#with-several-workers)).

HTTP interactions report shard 0.

## Next

[Split mode](./split-mode.md): run the gateway, workers and REST proxy as separate services.
