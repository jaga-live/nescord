const { command } = require('@nescord/core');

// Buttons and a plain await. Only the user who ran the command can click
// (the default for ctx.awaitComponent; pass userId: null to allow anyone);
// anyone else gets "This isn't for you."
module.exports = command({
  name: 'confirm',
  description: 'Ask for a yes or no',
  run: async (ctx) => {
    // wait.customId(name) makes an id that leads back to this wait, on
    // whichever replica runs this code. Start the wait before replying.
    const wait = ctx.awaitComponent({ timeout: '30s' });

    await ctx.reply({
      content: 'Are you sure?',
      components: [
        {
          type: 1, // action row
          components: [
            {
              type: 2,
              style: 3,
              label: 'Yes',
              custom_id: wait.customId('yes'),
            },
            { type: 2, style: 4, label: 'No', custom_id: wait.customId('no') },
          ],
        },
      ],
    });

    const clicked = await wait;

    if (!clicked) {
      return ctx.editReply({ content: 'Timed out.', components: [] });
    }

    // data.customId is the name given to wait.customId. Type 7 updates the
    // message the button was on.
    await ctx.bot.respond(clicked, {
      type: 7,
      data: {
        content: clicked.data.customId === 'yes' ? 'Done.' : 'Cancelled.',
        components: [],
      },
    });
  },
});
