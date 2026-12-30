const {
  PermissionFlagsBits,
  command,
  option,
  subcommand,
} = require('@nescord/core');
const { prefixesFor, resetPrefixes, setPrefixes } = require('../prefixes');

// Subcommands written inline.  /prefix set prefixes:"! ."   or   !prefix set ! .
module.exports = command({
  name: 'prefix',
  description: 'Text command prefixes for this server',
  subcommands: {
    show: subcommand({
      description: 'Show the prefixes',
      // ctx.prefix is the one the user typed ('/' for slash commands).
      run: (ctx) =>
        `Prefixes: ${prefixesFor(ctx).join(' ')} (you used ${ctx.prefix})`,
    }),
    set: subcommand({
      description: 'Set the prefixes, separated by spaces',
      permissions: { user: [PermissionFlagsBits.ManageGuild] },
      options: {
        prefixes: option.string('For example: ! .', {
          required: true,
          maxLength: 20,
        }),
      },
      async run(ctx) {
        const list = ctx.options.prefixes.split(/\s+/).filter(Boolean);

        setPrefixes(ctx.guildId, list);
        await ctx.reply(`Prefixes set to ${list.join(' ')}`);
      },
    }),
    reset: subcommand({
      description: 'Go back to the default prefixes',
      permissions: { user: [PermissionFlagsBits.ManageGuild] },
      async run(ctx) {
        resetPrefixes(ctx.guildId);
        await ctx.reply('Prefixes reset');
      },
    }),
  },
});
