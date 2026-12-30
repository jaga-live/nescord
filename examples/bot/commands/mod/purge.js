const { PermissionFlagsBits, option, subcommand } = require('@nescord/core');

module.exports = subcommand({
  description: 'Delete the latest messages in this channel',
  permissions: {
    user: [PermissionFlagsBits.ManageMessages],
    bot: [PermissionFlagsBits.ManageMessages],
  },
  options: {
    count: option.integer('How many', { required: true, min: 1, max: 10 }),
  },
  async run(ctx) {
    await ctx.defer({ ephemeral: true });

    const messages = await ctx.bot.messages.list(ctx.channelId, {
      limit: ctx.options.count,
    });

    for (const message of messages) {
      await ctx.bot.messages.delete(ctx.channelId, message.id, 'purge');
    }

    await ctx.reply({
      content: `Deleted ${messages.length} messages`,
      ephemeral: true,
    });

    // Text commands answer in the channel, so remove the note after a while.
    if (ctx.source === 'text') {
      setTimeout(() => ctx.deleteReply().catch(() => undefined), 5000);
    }
  },
});
