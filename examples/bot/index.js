const { bot } = require('./bot');

bot.on('ready', (ready) => {
  console.log(`Logged in as ${ready.username} (shard ${ready.shardId})`);
});

bot.on('resumed', ({ shardId }) => console.log(`Shard ${shardId} resumed`));

// The guild, its channels, roles and members are already cached when this runs.
bot.on('guildCreate', (guild) => {
  console.log(`In ${guild.name}: ${guild.channels.length} channels`);
});

bot.on('guildMemberAdd', async (member) => {
  const guild = await bot.guilds.get(member.guildId); // from the cache

  if (guild?.systemChannelId) {
    // Mentions are blocked by default, so this shows the name without a ping.
    await bot.messages.send(guild.systemChannelId, `Welcome <@${member.id}>!`);
  }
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

bot.start().catch((err) => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});

// stop() lets running events and commands finish first.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => bot.stop().then(() => process.exit(0)));
}
