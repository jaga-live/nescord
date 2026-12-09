const path = require('node:path');
const {
  createBot,
  DiscordAPIError,
  EventType,
  redis,
} = require('@nescord/core');
const { createClient } = require('redis');
const { prefixesFor } = require('./prefixes');
// Channels where commands stay silent, e.g. IGNORED_CHANNELS=123,456
const ignoredChannels = new Set(
  (process.env.IGNORED_CHANNELS ?? '').split(',').filter(Boolean),
);
// Text "commands" that are just canned answers: !rules
const customReplies = new Map([['rules', 'Be kind. No spam.']]);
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
    text: {
      prefix: prefixesFor,
      // A prefix matched but no command has that name.
      onUnknown: async (message, { name }) => {
        const answer = customReplies.get(name);

        if (answer) {
          await bot.messages.reply(message, answer);
        }
      },
    },
    // Runs before every command; return false to stop it silently.
    before: (ctx) => !ignoredChannels.has(ctx.channelId),
    // Runs after every command that ran: timing and errors, e.g. for metrics.
    after: (ctx, { ms, error }) => {
      if (error || ms > 2000) {
        console.log(`${ctx.name} took ${ms} ms`, error ? 'and failed' : '');
      }
    },
    // nescord's own answers, replaced. Return null to stay silent instead.
    messages: {
      unknownSubcommand: (ctx, { given, usages }) =>
        `${given ? `\`${given}\` is not part of ${ctx.name}. ` : ''}Try:\n` +
        usages.map((u) => `\`${ctx.prefix}${u}\``).join('\n'),
      cooldown: (ctx, { retryAfter }) => ({
        content: `Wait ${Math.ceil(retryAfter / 1000)}s before using ${ctx.name} again.`,
        ephemeral: true,
      }),
    },
    // Cooldowns are counted in cache.store below (Redis when REDIS_URL is set),
    // so every worker shares one count.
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

  // Optional: receive interactions over HTTP instead of the gateway. Set
  // DISCORD_PUBLIC_KEY and point the portal's Interactions Endpoint URL at
  // this bot's /interactions (port 3000, or the worker's port in split mode).
  interactions: process.env.DISCORD_PUBLIC_KEY ? {} : undefined,

  // /ask, /confirm and /feedback wait for an answer with a plain await. With
  // several workers, Redis lets the replica that waits receive it.
  collectors: {
    client: redisClient, // required on workers
    denied: 'Only the person who ran the command can use this.',
    drain: '20s', // a stopping worker lets open waits finish for this long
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
