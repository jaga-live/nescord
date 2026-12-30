const { DiscordAPIError, command } = require('@nescord/core');

module.exports = command({
  name: 'dm',
  description: 'Send yourself a direct message',
  async run(ctx) {
    await ctx.bot.users.dm(ctx.user.id, 'Hi from nescord!');
    await ctx.reply({ content: 'Check your DMs', ephemeral: true });
  },
  // Handles one known error here. Returning false hands every other error to
  // commands.onError in bot.js.
  onError(err, ctx) {
    if (err instanceof DiscordAPIError && err.code === 50007) {
      return ctx.reply({
        content: "I can't DM you. Allow direct messages from server members.",
        ephemeral: true,
      });
    }

    return false;
  },
});
