import {
  EventType,
  type EventMap,
  type GuildMemberDto,
  type UserDto,
} from '@nescord/ws';
import type { Channels } from './resources/channels';
import type { Guilds } from './resources/guilds';
import type { Members } from './resources/members';
import type { Messages } from './resources/messages';
import type { Roles } from './resources/roles';
import type { Users } from './resources/users';

export interface CachedResources {
  guilds: Guilds;
  channels: Channels;
  roles: Roles;
  members: Members;
  users: Users;
  messages: Messages;
}

/** Events that keep the cache fresh. They reach the bot even when `events` leaves them out. */
export const CACHE_EVENTS: readonly EventType[] = [
  EventType.GuildCreate,
  EventType.GuildUpdate,
  EventType.GuildDelete,
  EventType.ChannelCreate,
  EventType.ChannelUpdate,
  EventType.ChannelDelete,
  EventType.ThreadDelete,
  EventType.RoleCreate,
  EventType.RoleUpdate,
  EventType.RoleDelete,
  EventType.GuildMemberAdd,
  EventType.GuildMemberUpdate,
  EventType.GuildMemberRemove,
  EventType.GuildMembersChunk,
  EventType.GuildBanAdd,
  EventType.MessageCreate,
  EventType.MessageUpdate,
  EventType.MessageDelete,
  EventType.MessageDeleteBulk,
  EventType.InteractionCreate,
  EventType.VoiceStateUpdate,
  EventType.UserUpdate,
];

type Data<E extends keyof EventMap> = EventMap[E];

/**
 * Writes what an event says into the cache before handlers run. Roles are
 * evicted rather than patched, since events can arrive out of order. Message
 * updates evict too, because their payloads can be partial.
 */
export async function syncCache(
  cache: CachedResources,
  type: EventType,
  data: unknown,
): Promise<void> {
  switch (type) {
    case EventType.GuildCreate: {
      const { roles, channels, members, threads, large, ...guild } =
        data as Data<'guildCreate'>;

      await Promise.all([
        cache.guilds.remember(guild),
        cache.roles.remember(guild.id, roles),
        ...channels.map((c) => cache.channels.remember(c)),
        ...members.map((m) => rememberMember(cache, m)),
      ]);

      return;
    }

    case EventType.GuildUpdate:
      await cache.guilds.remember(data as Data<'guildUpdate'>);

      return;
    case EventType.GuildDelete: {
      const { id, unavailable } = data as Data<'guildDelete'>;

      // An outage, not a removal: keep the data until the guild comes back.
      if (!unavailable) {
        await Promise.all([
          cache.guilds.forget(id),
          cache.roles.forget(id),
          cache.members.forgetGuild(id),
        ]);
      }

      return;
    }

    case EventType.ChannelCreate:
    case EventType.ChannelUpdate:
      await cache.channels.remember(data as Data<'channelCreate'>);

      return;
    case EventType.ChannelDelete:
    case EventType.ThreadDelete:
      await cache.channels.forget((data as { id: string }).id);

      return;

    case EventType.RoleCreate:
    case EventType.RoleUpdate:
    case EventType.RoleDelete:
      await cache.roles.forget((data as { guildId: string }).guildId);

      return;

    case EventType.GuildMemberAdd:
    case EventType.GuildMemberUpdate:
      await rememberMember(cache, data as Data<'guildMemberAdd'>);

      return;
    case EventType.GuildMemberRemove: {
      const { guildId, user } = data as Data<'guildMemberRemove'>;

      await Promise.all([
        cache.members.forget(guildId, user.id),
        rememberUser(cache, user),
      ]);

      return;
    }

    case EventType.GuildMembersChunk:
      await Promise.all(
        (data as Data<'guildMembersChunk'>).members.map((m) =>
          rememberMember(cache, m),
        ),
      );

      return;
    case EventType.GuildBanAdd: {
      const { guildId, user } = data as Data<'guildBanAdd'>;

      await cache.members.forget(guildId, user.id);

      return;
    }

    case EventType.MessageCreate: {
      const message = data as Data<'messageCreate'>;

      await Promise.all([
        cache.messages.remember(message),
        // Webhook authors are not real users.
        message.author && !message.webhookId
          ? rememberUser(cache, message.author)
          : undefined,
        message.member && message.guildId
          ? cache.members.remember(message.member)
          : undefined,
      ]);

      return;
    }

    case EventType.MessageUpdate:
    case EventType.MessageDelete: {
      const message = data as Data<'messageDelete'>;

      await cache.messages.forget(message.channelId, message.id);

      return;
    }

    case EventType.MessageDeleteBulk: {
      const { channelId, ids } = data as Data<'messageDeleteBulk'>;

      await Promise.all(ids.map((id) => cache.messages.forget(channelId, id)));

      return;
    }

    case EventType.InteractionCreate: {
      const { user, member, data: body } = data as Data<'interactionCreate'>;

      await Promise.all([
        member ? rememberMember(cache, member) : rememberUser(cache, user),
        ...Object.values(body.resolved.members).map((m) =>
          rememberMember(cache, m),
        ),
        ...Object.values(body.resolved.users).map((u) =>
          rememberUser(cache, u),
        ),
      ]);

      return;
    }

    case EventType.VoiceStateUpdate: {
      const { member } = data as Data<'voiceStateUpdate'>;

      if (member) {
        await rememberMember(cache, member);
      }

      return;
    }

    case EventType.UserUpdate:
      await Promise.all([
        rememberUser(cache, data as Data<'userUpdate'>),
        cache.users.forget('@me'),
      ]);

      return;
  }
}

/**
 * Interaction members carry channel permissions that are not part of the
 * member, and resolved members may lack a user; neither belongs in the cache.
 */
function rememberMember(cache: CachedResources, member: GuildMemberDto) {
  if (!member.guildId || !member.id) {
    return undefined;
  }

  const { permissions, ...plain } = member;

  return Promise.all([
    cache.members.remember(plain),
    member.user.id ? rememberUser(cache, member.user) : undefined,
  ]);
}

function rememberUser(cache: CachedResources, user: UserDto) {
  return user.id ? cache.users.remember(user) : undefined;
}
