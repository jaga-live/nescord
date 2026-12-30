const { command, option } = require('@nescord/core');

// Number and yes/no options.  /roll sides:20 secret:true   or   !roll 20 yes
module.exports = command({
  name: 'roll',
  description: 'Roll a die',
  contexts: ['guild', 'dm'],
  options: {
    sides: option.integer('Sides (default 6)', { min: 2, max: 1000 }),
    secret: option.boolean('Only you see the result'),
  },
  run(ctx) {
    const sides = ctx.options.sides ?? 6;
    const roll = 1 + Math.floor(Math.random() * sides);

    // Returning a message answers the command, like ctx.reply would.
    // ephemeral works for slash commands; text commands reply normally.
    return { content: `🎲 ${roll} / ${sides}`, ephemeral: ctx.options.secret };
  },
});
