const {
  PermissionFlagsBits,
  command,
  option,
  subcommand,
} = require('@nescord/core');

// A folder is one command: this index.js defines /mod. Bigger subcommands live
// in their own files; small ones are written inline.
module.exports = command({
  name: 'mod',
  description: 'Moderation',
  // Members without Moderate Members don't see /mod at all.
  permissions: { user: [PermissionFlagsBits.ModerateMembers] },
  subcommands: {
    ban: require('./ban'),
    timeout: require('./timeout'),
    purge: require('./purge'),

    kick: subcommand({
      description: 'Kick a member',
      permissions: {
        user: [PermissionFlagsBits.KickMembers],
        bot: [PermissionFlagsBits.KickMembers],
      },
      options: {
        member: option.member('Who', { required: true }),
        reason: option.string('Why'),
      },
      async run(ctx) {
        const { member, reason } = ctx.options;

        await ctx.bot.members.kick(ctx.guildId, member.id, reason);
        await ctx.reply(`Kicked ${member.user.username}`);
      },
    }),

    unban: subcommand({
      description: 'Lift a ban',
      permissions: {
        user: [PermissionFlagsBits.BanMembers],
        bot: [PermissionFlagsBits.BanMembers],
      },
      options: { user: option.user('Who', { required: true }) },
      async run(ctx) {
        await ctx.bot.members.unban(ctx.guildId, ctx.options.user.id);
        await ctx.reply(`Unbanned ${ctx.options.user.username}`);
      },
    }),

    nick: subcommand({
      description: 'Change your nickname',
      permissions: {
        user: [PermissionFlagsBits.ChangeNickname],
        bot: [PermissionFlagsBits.ManageNicknames],
      },
      options: { name: option.string('New nickname; leave empty to reset') },
      async run(ctx) {
        await ctx.bot.members.edit(ctx.guildId, ctx.user.id, {
          nick: ctx.options.name ?? null,
        });
        await ctx.reply('Nickname updated');
      },
    }),
  },
});
