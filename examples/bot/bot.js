const path = require('node:path');
const { createBot, DiscordAPIError, EventType } = require('@nescord/core');
const { prefixesFor } = require('./prefixes');
// One bot, every role. NESCORD_ROLE decides what this process runs:
// all (default, one process), gateway, worker or rest. Nothing below changes.
const bot = createBot({
  token: process.env.DISCORD_BOT_TOKEN,

  // Only forward the events you handle. Events that keep the cache fresh
  // (guilds, channels, roles, members, messages) are always forwarded.
  events: [
    EventType.Ready,
    EventType.Resumed,
    EventType.GuildCreate,
    EventType.GuildMemberAdd,
    EventType.MessageCreate,
  ],

  gateway: {
    presence: {
      status: 'online',
      activities: [{ name: '/help', type: 0 }], // 0 = "Playing"
    },
  },

  // Only used by the gateway, worker and rest roles.
  split: {
    workerUrl: process.env.WORKER_URL,
    restUrl: process.env.REST_URL,
    secret: process.env.NESCORD_SECRET,
  },

  commands: {
    // Every file in commands/, and every folder's index.js, is one command.
    path: path.join(__dirname, 'commands'),
    // Text commands: "!ping". The prefix can differ per server (see prefixes.js).
    text: { prefix: prefixesFor },
    // Register slash commands on start: 'off', 'global' or 'guild:<id>'.
    // NESCORD_COMMANDS_SYNC in .env overrides it.
    sync: 'off',
    // Runs when a command throws and its own onError did not answer.
    onError: async (err, ctx) => {
      console.error(`/${ctx.name} failed`, err);

      const text =
        err instanceof DiscordAPIError
          ? `Discord said: ${err.message}`
          : 'Something went wrong.';

      await ctx.reply({ content: text.slice(0, 500), ephemeral: true });
    },
  },

  // Each resource has its own time to live and size limit; max: 0 turns it off.
  // Defaults are fine for most bots. Use a shared store when you run several workers.
  cache: {
    resources: {
      member: { ttl: '10m', max: 50_000 },
      message: { ttl: '5m', max: 5_000 },
    },
  },
});

module.exports = { bot };
