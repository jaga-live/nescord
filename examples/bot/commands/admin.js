const {
  PermissionFlagsBits,
  command,
  group,
  option,
  subcommand,
} = require('@nescord/core');
// Owner-only tools that change real things. Try them in a test server.
// The permission below only hides /admin; each subcommand checks the owner itself.
const isOwner = (ctx) => ctx.user.id === process.env.OWNER_ID;
const notOwner = {
  content: 'Only the bot owner can use this.',
  ephemeral: true,
};

module.exports = command({
  name: 'admin',
  description: 'Bot owner tools',
  permissions: { user: [PermissionFlagsBits.ManageGuild] },
  subcommands: {
    // A group: /admin cache show, /admin cache edit, /admin cache clear
    cache: group({
      description: 'Look at and change the cache',
      subcommands: {
        show: subcommand({
          description: 'Where your member data comes from',
          async run(ctx) {
            if (!isOwner(ctx)) {
              return ctx.reply(notOwner);
            }

            const { members } = ctx.bot;
            const cached = await members.get(ctx.guildId, ctx.user.id, {
              cacheOnly: true, // never calls Discord; null on a miss
            });
            const fresh = await members.get(ctx.guildId, ctx.user.id, {
              force: true, // skips the cache, then caches the result
            });

            await ctx.reply(
              `In cache before: ${cached ? 'yes' : 'no'}. Fetched ${fresh?.user.username} from Discord.`,
            );
          },
        }),

        edit: subcommand({
          description: 'Change your cached nickname (Discord is not touched)',
          options: {
            nick: option.string('Nickname to store', { required: true }),
          },
          async run(ctx) {
            if (!isOwner(ctx)) {
              return ctx.reply(notOwner);
            }

            const { members } = ctx.bot;
            const member = await members.get(ctx.guildId, ctx.user.id);

            if (!member) {
              return ctx.reply('You are not in this server');
            }

            // remember() writes into the cache, forget() removes one entry.
            await members.remember({ ...member, nick: ctx.options.nick });

            const cached = await members.get(ctx.guildId, ctx.user.id);

            await ctx.reply(
              `Cached nick is now "${cached?.nick}". /admin cache clear resets it.`,
            );
          },
        }),

        clear: subcommand({
          description: 'Empty the member cache',
          async run(ctx) {
            if (!isOwner(ctx)) {
              return ctx.reply(notOwner);
            }

            await ctx.bot.members.clear();
            await ctx.reply('Member cache cleared');
          },
        }),
      },
    }),

    roles: subcommand({
      description: 'Create, edit, give, take and delete a role',
      permissions: { bot: [PermissionFlagsBits.ManageRoles] },
      async run(ctx) {
        if (!isOwner(ctx)) {
          return ctx.reply(notOwner);
        }

        const { roles, members } = ctx.bot;
        const role = await roles.create(ctx.guildId, { name: 'nescord-demo' });

        await roles.edit(ctx.guildId, role.id, { color: 0x5865f2 });
        await members.addRole(ctx.guildId, ctx.user.id, role.id);
        await members.removeRole(ctx.guildId, ctx.user.id, role.id);
        await roles.delete(ctx.guildId, role.id);
        await ctx.reply('Role created, edited, given, taken and deleted');
      },
    }),

    channels: subcommand({
      description: 'Create, edit and delete a channel',
      permissions: { bot: [PermissionFlagsBits.ManageChannels] },
      async run(ctx) {
        if (!isOwner(ctx)) {
          return ctx.reply(notOwner);
        }

        const { channels } = ctx.bot;
        const channel = await channels.create(ctx.guildId, {
          name: 'nescord-demo',
        });

        await channels.edit(channel.id, { topic: 'temporary' });
        await channels.delete(channel.id);
        await ctx.reply('Channel created, edited and deleted');
      },
    }),

    rename: subcommand({
      description: 'Rename the server',
      text: false, // slash only
      permissions: { bot: [PermissionFlagsBits.ManageGuild] },
      options: {
        name: option.string('New name', { required: true, maxLength: 100 }),
      },
      async run(ctx) {
        if (!isOwner(ctx)) {
          return ctx.reply(notOwner);
        }

        await ctx.bot.guilds.edit(ctx.guildId, { name: ctx.options.name });
        await ctx.reply('Renamed');
      },
    }),

    rest: subcommand({
      description: 'Call Discord directly, without the cache',
      slash: false, // text only: !admin rest
      async run(ctx) {
        if (!isOwner(ctx)) {
          return ctx.reply(notOwner);
        }

        // Typed calls for common endpoints, request() for anything else.
        const emojis = await ctx.bot.rest.emoji.list(ctx.guildId);
        const invites = await ctx.bot.rest.guild.getInvites(ctx.guildId);
        const gateway = /** @type {{ shards: number }} */ (
          await ctx.bot.rest.request('GET', '/gateway/bot')
        );

        await ctx.reply(
          `${emojis.length} emojis, ${invites.length} invites; Discord suggests ${gateway.shards} shard(s)`,
        );
      },
    }),

    boom: subcommand({
      description: 'Throw an error to see commands.onError',
      run(ctx) {
        if (!isOwner(ctx)) {
          return ctx.reply(notOwner);
        }

        throw new Error('boom');
      },
    }),
  },
});
