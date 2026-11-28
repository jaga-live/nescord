const { command } = require('@nescord/core');

module.exports = command({
  name: 'help',
  description: 'List every command',
  run(ctx) {
    const lines = ctx.bot.commands.allLeaves().map((cmd) => {
      const kinds = [cmd.slash && 'slash', cmd.text && 'text'].filter(Boolean);

      return `\`${cmd.path.join(' ')}\` (${kinds.join(', ')})`;
    });

    return ctx.reply({ content: lines.join('\n'), ephemeral: true });
  },
});
