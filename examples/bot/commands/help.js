const { command } = require('@nescord/core');

module.exports = command({
  name: 'help',
  description: 'List every command',
  category: 'Info',
  async run(ctx) {
    // Members who can't moderate don't need to see moderation commands.
    const canModerate = await ctx.hasPermission('ModerateMembers');
    const byCategory = new Map();

    for (const leaf of ctx.bot.commands.allLeaves()) {
      // Leaves carry each level's metadata: category, merged meta, description.
      const category = leaf.category ?? 'Other';

      if (leaf.meta.hidden || (category === 'Moderation' && !canModerate)) {
        continue;
      }

      const kinds = [leaf.slash && 'slash', leaf.text && 'text'].filter(
        Boolean,
      );
      const lines = byCategory.get(category) ?? [];

      lines.push(
        `\`${leaf.path.join(' ')}\` ${leaf.description} (${kinds.join(', ')})`,
      );
      byCategory.set(category, lines);
    }

    const text = [...byCategory]
      .map(([category, lines]) => `**${category}**\n${lines.join('\n')}`)
      .join('\n\n');

    return ctx.reply({ content: text, ephemeral: true });
  },
});
