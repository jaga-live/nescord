const { bot, redisClient } = require('./bot');

bot.on('ready', (ready) => {
  console.log(`Logged in as ${ready.user.username} (shard ${ready.shardId})`);
});

bot.on('resumed', ({ shardId }) => console.log(`Shard ${shardId} resumed`));

// Every handler gets a second argument saying which shard the event came from.

// The guild, its channels, roles and members are already cached when this runs.
bot.on('guildCreate', (guild, { shardId }) => {
  console.log(
    `In ${guild.name} (shard ${shardId}): ${guild.channels.length} channels`,
  );
});

bot.on('guildMemberAdd', async (member) => {
  const guild = await bot.guilds.get(member.guildId); // from the cache

  if (guild?.systemChannelId) {
    // Mentions are blocked by default, so this shows the name without a ping.
    await bot.messages.send(guild.systemChannelId, `Welcome <@${member.id}>!`);
  }
});

// Audit log entries are cached for a minute (see bot.js), so other handlers
// can look this one up with bot.auditLogs.get(guildId, entry.id).
bot.on('guildAuditLogEntryCreate', (entry) => {
  console.log(`Audit: user ${entry.userId} did action ${entry.actionType}`);
});

// Answers the first "hello", then removes itself with off().
async function sayHelloOnce(message) {
  if (message.author?.bot || message.content.toLowerCase() !== 'hello') {
    return;
  }

  bot.off('messageCreate', sayHelloOnce);
  await bot.messages.reply(message, 'Hello! I only say this once.');
}

bot.on('messageCreate', sayHelloOnce);

// The modal from /feedback. Commands answer through ctx.reply; other
// interactions answer with bot.respond (it works over the gateway and HTTP).
bot.on('interactionCreate', async (interaction) => {
  if (interaction.type !== 5 || interaction.data.customId !== 'feedback') {
    return;
  }

  console.log(
    `Feedback from ${interaction.user.username}:`,
    interaction.data.fields?.text,
  );
  await bot.respond(interaction, {
    type: 4,
    data: { content: 'Thanks for the feedback!', flags: 64 },
  });
});

async function main() {
  await redisClient?.connect();
  await bot.start();
}

main().catch((err) => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});

// stop() lets running events and commands finish first.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await bot.stop();
    await redisClient?.close();
    process.exit(0);
  });
}
