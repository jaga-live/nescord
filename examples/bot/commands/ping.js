const { command } = require('@nescord/core');

// The simplest command. Works as /ping, !ping, !p and "@Bot ping", in servers and DMs.
module.exports = command({
  name: 'ping',
  description: 'Check the bot is alive',
  aliases: ['p'],
  contexts: ['guild', 'dm'],
  run: (ctx) =>
    ctx.reply(
      `Pong! ${ctx.source} command on shard ${ctx.shardId + 1} of ${ctx.shardCount}`,
    ),
});
