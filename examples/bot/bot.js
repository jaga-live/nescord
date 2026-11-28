const path = require('node:path');
const {
  createBot,
  DiscordAPIError,
  EventType,
  redis,
} = require('@nescord/core');
const { createClient } = require('redis');
const { prefixesFor } = require('./prefixes');
// Running several workers? Set REDIS_URL so they all share one cache.
// index.js connects this client before the bot starts.
const redisClient = process.env.REDIS_URL
  ? createClient({ url: process.env.REDIS_URL })
  : undefined;
// One bot, every role. NESCORD_ROLE decides what this process runs:
// all (default, one process), gateway, worker or rest. Nothing below changes.
const bot = createBot({
  token: process.env.DISCORD_BOT_TOKEN,

  // Only forward the events you handle. The events that keep your cached
  // resources fresh are always forwarded too.
  events: [
    EventType.Ready,
    EventType.Resumed,
    EventType.GuildCreate,
    EventType.GuildMemberAdd,
    EventType.GuildAuditLogEntryCreate,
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

  // Guilds, channels, roles and members are cached by default. Turn others on
  // with true or { ttl, max }; false turns one off. max only applies in memory.
  cache: {
    store: redisClient ? redis({ client: redisClient }) : undefined, // default: memory
    resources: {
      member: { ttl: '10m', max: 50_000 },
      user: true,
      auditLog: { ttl: '1m' }, // short: recent entries only, e.g. for anti-nuke checks
      ban: true,
      voiceState: true,
    },
  },
});

module.exports = { bot, redisClient };
