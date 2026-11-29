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
  // Several Discord calls: acknowledge first ("thinking…" for slash, typing for text).
  defer: 'ephemeral',
  async run(ctx) {
    const { text, channel, style } = ctx.options;
    const channelId = channel?.id ?? ctx.channelId;

    // permissions.bot is checked in this channel; check the target one too.
    if (!(await ctx.botHasPermission('SendMessages', channelId))) {
      return ctx.reply({
        content: `I can't post in <#${channelId}>`,
        ephemeral: true,
      });
    }

    const sent = await ctx.bot.messages.send(
      channelId,
      style === 'shout' ? text.toUpperCase() : text,
    );

    await ctx.bot.messages.react(channelId, sent.id, '👍');
    await ctx.bot.messages.edit(channelId, sent.id, `${sent.content} ✅`);
    // Text commands: a plain message instead of a reply to the user's message.
    await ctx.send({ content: 'Posted', ephemeral: true });
  },
});
