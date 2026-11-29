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
  category: 'Moderation',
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

        // Not yourself, the owner or the bot, and below both your and my roles.
        if (!(await ctx.canModerate(member))) {
          return ctx.reply({
            content: "You can't kick them.",
            ephemeral: true,
          });
        }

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
        const { user } = ctx.options;

        // Bans are cached (see bot.js): checked from the cache, then Discord.
        if (!(await ctx.bot.bans.get(ctx.guildId, user.id))) {
          return ctx.reply({
            content: `${user.username} is not banned`,
            ephemeral: true,
          });
        }

        await ctx.bot.bans.remove(ctx.guildId, user.id);
        await ctx.reply(`Unbanned ${user.username}`);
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
