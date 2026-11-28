const {
  Checks,
  DiscordAPIError,
  PermissionFlagsBits,
  option,
  subcommand,
} = require('@nescord/core');

module.exports = subcommand({
  description: 'Ban a member',
  permissions: {
    user: [PermissionFlagsBits.BanMembers],
    bot: [PermissionFlagsBits.BanMembers],
  },
  options: {
    user: option.user('Who to ban', { required: true }),
    days: option.integer('Delete their messages from the last N days', {
      min: 0,
      max: 7,
    }),
    reason: option.string('Why', { maxLength: 200 }), // text commands: the rest of the line
  },
  async run(ctx) {
    const { user, days = 0, reason } = ctx.options;

    // Checks answer yes or no; what to do about a "no" is up to you.
    if (!(await Checks.outranks(ctx.bot, ctx.guildId, ctx.user.id, user.id))) {
      return ctx.reply({
        content: 'You can only ban members below your highest role.',
        ephemeral: true,
      });
    }

    await ctx.bot.members.ban(ctx.guildId, user.id, {
      reason,
      deleteMessageSeconds: days * 86_400,
    });
    await ctx.reply(`Banned **${user.username}**`);
  },
  onError(err, ctx) {
    if (err instanceof DiscordAPIError && err.code === 50013) {
      return ctx.reply({
        content: "I can't ban them: their top role is above mine.",
        ephemeral: true,
      });
    }

    return false; // let commands.onError in bot.js handle it
  },
});
