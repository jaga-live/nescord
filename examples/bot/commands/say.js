const {
  ChannelType,
  PermissionFlagsBits,
  command,
  option,
} = require('@nescord/core');

// Text, channel and choice options; send, react to and edit a message.
// /say text:hi channel:#general style:Shout   or   !say hi #general shout
module.exports = command({
  name: 'say',
  description: 'Make the bot post a message',
  permissions: {
    user: [PermissionFlagsBits.ManageMessages], // members without it don't see /say
    bot: [PermissionFlagsBits.SendMessages],
  },
  options: {
    text: option.string('What to say', { required: true, maxLength: 1000 }),
    channel: option.channel('Where (default: here)', {
      types: [ChannelType.GuildText],
    }),
    style: option.string('How to say it', {
      choices: { Normal: 'normal', Shout: 'shout' },
    }),
  },
  async run(ctx) {
    const { text, channel, style } = ctx.options;
    const channelId = channel?.id ?? ctx.channelId;
    const sent = await ctx.bot.messages.send(
      channelId,
      style === 'shout' ? text.toUpperCase() : text,
    );

    await ctx.bot.messages.react(channelId, sent.id, '👍');
    await ctx.bot.messages.edit(channelId, sent.id, `${sent.content} ✅`);
    await ctx.reply({ content: 'Posted', ephemeral: true });
  },
});
