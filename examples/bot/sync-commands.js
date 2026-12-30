// Registers slash commands without starting the bot, e.g. in a deploy step:
//   npm run sync -- guild:123456789012345678
//   npm run sync -- global
const { bot } = require('./bot');

bot
  .syncCommands(process.argv[2] ?? 'global')
  .then((results) => console.log(results))
  .finally(() => bot.stop());
