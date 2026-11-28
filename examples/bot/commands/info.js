const { command, option, subcommand } = require('@nescord/core');

// Lookups. bot.guilds, bot.channels, ... read the cache first, so repeats are free.
module.exports = command({
  name: 'info',
  description: 'Look things up',
  aliases: ['i'],
  subcommands: {
    bot: subcommand({
      description: 'How many servers the bot is in',
      async run(ctx) {
        // Discord's count across every shard and worker; refreshed by Discord, not live.
        const guilds = await ctx.bot.guilds.count();

        await ctx.reply(
          `I'm in about ${guilds} servers, running ${ctx.shardCount} shard(s)`,
        );
      },
    }),

    server: subcommand({
      description: 'This server, its channels and roles',
      async run(ctx) {
        // Slash shows "thinking...", text shows typing.
        await ctx.defer();

        const guild = await ctx.bot.guilds.get(ctx.guildId);
        const channels = await ctx.bot.channels.list(ctx.guildId); // always asks Discord
        const roles = await ctx.bot.roles.list(ctx.guildId);

        await ctx.reply(
          `**${guild?.name}**: ${channels.length} channels, ${roles?.length} roles`,
        );
        // After the first reply, reply() and followUp() both send a new message.
        await ctx.followUp({
          content: `Server id: ${ctx.guildId}`,
          ephemeral: true,
        });
      },
    }),

    user: subcommand({
      description: 'A member and their roles (default: you)',
      options: { member: option.member('Who') },
      async run(ctx) {
        const member =
          ctx.options.member ??
          (await ctx.bot.members.get(ctx.guildId, ctx.user.id));
        const roles = (await ctx.bot.roles.list(ctx.guildId)) ?? [];
        const names = roles
          .filter((role) => member?.roles.includes(role.id))
          .map((role) => role.name);
        const voice = await ctx.bot.voiceStates.get(ctx.guildId, member?.id);
        const where = voice ? `, in <#${voice.channelId}>` : '';

        await ctx.reply(
          `**${member?.nick ?? member?.user.username}** has ${names.join(', ') || 'no roles'}${where}`,
        );
      },
    }),

    role: subcommand({
      description: 'A role',
      options: { role: option.role('Which role', { required: true }) },
      run: (ctx) =>
        ctx.reply(
          `@${ctx.options.role.name} is at position ${ctx.options.role.position}`,
        ),
    }),

    channel: subcommand({
      description: 'A channel (default: this one)',
      options: { channel: option.channel('Which channel') },
      async run(ctx) {
        const channel =
          ctx.options.channel ?? (await ctx.bot.channels.get(ctx.channelId));

        await ctx.reply(`#${channel?.name}: ${channel?.topic ?? 'no topic'}`);
      },
    }),

    members: subcommand({
      description: 'List members, or search by name',
      options: { search: option.string('Name starts with') },
      async run(ctx) {
        const { search } = ctx.options;
        const members = search
          ? await ctx.bot.members.search(ctx.guildId, search, 10)
          : await ctx.bot.members.list(ctx.guildId, { limit: 10 });
        const names = members.map((member) => member.user.username);

        await ctx.reply(names.join(', ') || 'No members found');
      },
    }),
  },
});
