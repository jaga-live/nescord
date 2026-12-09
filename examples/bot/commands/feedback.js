const { command } = require('@nescord/core');

// Slash only: a modal is a form Discord shows in the app. awaitModal gives the
// submit back to this code, on whichever replica runs the command.
module.exports = command({
  name: 'feedback',
  description: 'Send feedback to the bot owner',
  text: false,
  run: async (ctx) => {
    const submit = ctx.awaitModal({ timeout: '5m' });

    await ctx.showModal({
      custom_id: submit.customId('feedback'),
      title: 'Feedback',
      components: [
        {
          type: 1, // action row
          components: [
            {
              type: 4, // text input
              custom_id: 'text',
              label: 'What should we know?',
              style: 2, // paragraph
              required: true,
              max_length: 1000,
            },
          ],
        },
      ],
    });

    const sent = await submit;

    if (sent) {
      console.log(
        `Feedback from ${sent.user.username}:`,
        sent.data.fields?.text,
      );
      await ctx.bot.respond(sent, {
        type: 4,
        data: { content: 'Thanks for the feedback!', flags: 64 },
      });
    }
  },
});
