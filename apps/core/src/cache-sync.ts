import {
  EventType,
  type EventMap,
  type GuildMemberDto,
  type UserDto,
} from '@nescord/ws';
import type { ResourceName } from './cache/resource-cache';
import type { AuditLogs } from './resources/audit-logs';
import type { Bans } from './resources/bans';
import type { Channels } from './resources/channels';
import type { Guilds } from './resources/guilds';
import type { Members } from './resources/members';
import type { Messages } from './resources/messages';
import type { Roles } from './resources/roles';
import type { Users } from './resources/users';
import type { VoiceStates } from './resources/voice-states';

export interface CachedResources {
  guilds: Guilds;
  channels: Channels;
  roles: Roles;
  members: Members;
  users: Users;
  messages: Messages;
  auditLogs: AuditLogs;
  bans: Bans;
  voiceStates: VoiceStates;
}

const { GuildCreate, GuildDelete } = EventType;

/**
 * Events that keep each resource's cache fresh. The events of every cached
 * resource reach the bot even when `events` leaves them out.
 */
export const CACHE_EVENTS: Readonly<
  Record<ResourceName, readonly EventType[]>
> = {
  guild: [GuildCreate, EventType.GuildUpdate, GuildDelete],
  channel: [
    GuildCreate,
    EventType.ChannelCreate,
    EventType.ChannelUpdate,
    EventType.ChannelDelete,
    EventType.ThreadDelete,
  ],
  role: [
    GuildCreate,
    GuildDelete,
    EventType.RoleCreate,
    EventType.RoleUpdate,
    EventType.RoleDelete,
  ],
  member: [
    GuildCreate,
    GuildDelete,
    EventType.GuildMemberAdd,
    EventType.GuildMemberUpdate,
    EventType.GuildMemberRemove,
    EventType.GuildMembersChunk,
    EventType.GuildBanAdd,
    EventType.MessageCreate,
    EventType.InteractionCreate,
    EventType.VoiceStateUpdate,
  ],
  user: [
    GuildCreate,
    EventType.GuildMemberAdd,
    EventType.GuildMemberUpdate,
    EventType.GuildMemberRemove,
    EventType.GuildMembersChunk,
    EventType.MessageCreate,
    EventType.InteractionCreate,
    EventType.UserUpdate,
  ],
  message: [
    EventType.MessageCreate,
    EventType.MessageUpdate,
    EventType.MessageDelete,
    EventType.MessageDeleteBulk,
  ],
  auditLog: [GuildDelete, EventType.GuildAuditLogEntryCreate],
  ban: [GuildDelete, EventType.GuildBanAdd, EventType.GuildBanRemove],
  voiceState: [GuildCreate, GuildDelete, EventType.VoiceStateUpdate],
};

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
      const guild = data as Data<'guildCreate'>;

      // An outage stub has no data worth caching over what is already there.
      if (guild.unavailable) {
        return;
      }

      await Promise.all([
        cache.guilds.remember(guild),
        cache.roles.remember(guild.id, guild.roles),
        ...guild.channels.map((c) => cache.channels.remember(c)),
        ...guild.members.map((m) => rememberMember(cache, m)),
        ...guild.voiceStates.map((v) => cache.voiceStates.remember(v)),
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
          cache.voiceStates.forgetGuild(id),
          cache.bans.forgetGuild(id),
          cache.auditLogs.forgetGuild(id),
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
      const ban = data as Data<'guildBanAdd'>;

      await Promise.all([
        cache.members.forget(ban.guildId, ban.user.id),
        cache.bans.remember(ban),
      ]);

      return;
    }

    case EventType.GuildBanRemove: {
      const { guildId, user } = data as Data<'guildBanRemove'>;

      await cache.bans.forget(guildId, user.id);

      return;
    }

    case EventType.GuildAuditLogEntryCreate:
      await cache.auditLogs.remember(data as Data<'guildAuditLogEntryCreate'>);

      return;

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
      const state = data as Data<'voiceStateUpdate'>;

      await Promise.all([
        cache.voiceStates.remember(state),
        state.member ? rememberMember(cache, state.member) : undefined,
      ]);

      return;
    }

    case EventType.UserUpdate:
      // Discord sends it for the bot's own user only.
      cache.users.rememberMe(data as Data<'userUpdate'>);
      await rememberUser(cache, data as Data<'userUpdate'>);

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
