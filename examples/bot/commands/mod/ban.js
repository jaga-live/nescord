const {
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

    // Each check answers yes or no, so every case gets its own message.
    // ctx.canModerate(user) does all of them at once when one message is enough.
    if (user.id === ctx.user.id) {
      return ctx.reply({ content: "You can't ban yourself.", ephemeral: true });
    }

    if (await ctx.isGuildOwner(user)) {
      return ctx.reply({
        content: "The owner can't be banned.",
        ephemeral: true,
      });
    }

    if (!(await ctx.outranks(user))) {
      return ctx.reply({
        content: 'You can only ban members below your highest role.',
        ephemeral: true,
      });
    }

    if (!(await ctx.botOutranks(user))) {
      return ctx.reply({
        content: 'My highest role must be above theirs.',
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
