const { command } = require('@nescord/core');

// Waits for the user's next message in this channel. The code after `await`
// runs once; null means they did not answer in time.
module.exports = command({
  name: 'ask',
  description: 'Ask me to guess your favourite colour',
  run: async (ctx) => {
    // Start waiting before replying, so a very fast answer is not missed.
    const answer = ctx.awaitMessage({ timeout: '30s' });

    await ctx.reply('What is your favourite colour?');

    const message = await answer;

    return message
      ? `${message.content} is a fine colour.`
      : 'No answer? Maybe next time.';
  },
});
