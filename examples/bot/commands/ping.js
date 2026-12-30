const { command } = require('@nescord/core');

// The simplest command. Works as /ping, !ping, !p and "@Bot ping", in servers and DMs.
module.exports = command({
  name: 'ping',
  description: 'Check the bot is alive',
  category: 'Info', // for /help
  aliases: ['p'],
  contexts: ['guild', 'dm'],
  // Every window must allow the use: 3 per 10 s for each user in each server,
  // and 30 per minute for the whole server.
  cooldown: [
    { seconds: 10, uses: 3 },
    { seconds: 60, uses: 30, per: 'guild' },
  ],
  async run(ctx) {
    const started = Date.now();

    await ctx.reply('Pong!');
    // Changes the answer above, for slash and text alike.
    await ctx.editReply(
      `Pong! ${Date.now() - started} ms, ${ctx.source} command on shard ${ctx.shardId + 1} of ${ctx.shardCount}`,
    );
  },
});
