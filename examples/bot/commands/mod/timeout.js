const {
  Checks,
  PermissionFlagsBits,
  option,
  subcommand,
} = require('@nescord/core');

module.exports = subcommand({
  description: 'Time a member out',
  permissions: {
    user: [PermissionFlagsBits.ModerateMembers],
    bot: [PermissionFlagsBits.ModerateMembers],
  },
  options: {
    member: option.member('Who', { required: true }),
    minutes: option.integer('How long; 0 clears it', {
      required: true,
      min: 0,
      max: 40_320, // Discord allows up to 28 days
    }),
  },
  async run(ctx) {
    const { member, minutes } = ctx.options;

    // The same checks outside a command: Checks.canModerate(bot, guildId, actorId, targetId).
    if (!(await Checks.botOutranks(ctx.bot, ctx.guildId, member.id))) {
      return ctx.reply({
        content: 'My highest role must be above theirs.',
        ephemeral: true,
      });
    }

    await ctx.bot.members.timeout(ctx.guildId, member.id, minutes * 60);
    await ctx.reply(
      minutes
        ? `Timed out ${member.user.username} for ${minutes} minutes`
        : 'Timeout cleared',
    );
  },
});
