const { command } = require('@nescord/core');

// Slash only: a modal is a form Discord shows in the app. The answer arrives
// as an interactionCreate event (see index.js).
module.exports = command({
  name: 'feedback',
  description: 'Send feedback to the bot owner',
  text: false,
  run: (ctx) =>
    ctx.showModal({
      custom_id: 'feedback',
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
    }),
});
