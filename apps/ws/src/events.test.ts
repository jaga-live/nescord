import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_EVENTS } from './enum/event-type.enum';
import { dispatchNamesFor, toEvent, type EventMap } from './events';

const map = <K extends keyof EventMap>(t: string, d: unknown) =>
  toEvent({ t, s: 0, d })?.data as EventMap[K];
const member = { user: { id: 'u1', username: 'ann' }, roles: ['r1'] };

test('nested members get the guild id from the event', () => {
  const reaction = map<'messageReactionAdd'>('MESSAGE_REACTION_ADD', {
    guild_id: 'g1',
    channel_id: 'c1',
    message_id: 'm1',
    user_id: 'u1',
    member,
    emoji: { name: '👍' },
  });
  const typing = map<'typingStart'>('TYPING_START', {
    guild_id: 'g1',
    channel_id: 'c1',
    user_id: 'u1',
    member,
  });
  const voice = map<'voiceStateUpdate'>('VOICE_STATE_UPDATE', {
    guild_id: 'g1',
    user_id: 'u1',
    member,
  });

  assert.equal(reaction.member?.guildId, 'g1');
  assert.equal(typing.member?.guildId, 'g1');
  assert.equal(voice.member?.guildId, 'g1');
});

test('DM events have a null guild id', () => {
  const message = map<'messageCreate'>('MESSAGE_CREATE', {
    id: 'm1',
    channel_id: 'c1',
    author: { id: 'u1', username: 'ann' },
  });
  const deleted = map<'messageDelete'>('MESSAGE_DELETE', {
    id: 'm1',
    channel_id: 'c1',
  });

  assert.equal(message.guildId, null);
  assert.equal(deleted.guildId, null);
});

test('guildDelete and guildMemberRemove only carry what Discord sends', () => {
  assert.deepEqual(map('GUILD_DELETE', { id: 'g1', unavailable: true }), {
    id: 'g1',
    unavailable: true,
  });
  assert.deepEqual(map('GUILD_DELETE', { id: 'g1' }), {
    id: 'g1',
    unavailable: false,
  });

  const removed = map<'guildMemberRemove'>('GUILD_MEMBER_REMOVE', {
    guild_id: 'g1',
    user: { id: 'u1', username: 'ann' },
  });

  assert.equal(removed.guildId, 'g1');
  assert.equal(removed.user.id, 'u1');
  assert.equal('roles' in removed, false);
});

test('ready includes guild ids and resume details', () => {
  const ready = map<'ready'>('READY', {
    user: { id: 'b1', username: 'bot', discriminator: '0' },
    application: { id: 'a1' },
    guilds: [{ id: 'g1', unavailable: true }],
    session_id: 's1',
    resume_gateway_url: 'wss://resume',
    shard: [0, 2],
  });

  assert.deepEqual(ready.guildIds, ['g1']);
  assert.equal(ready.sessionId, 's1');
  assert.equal(ready.resumeGatewayUrl, 'wss://resume');
  assert.equal(ready.shardCount, 2);
});

test('message embeds and components use camelCase keys', () => {
  const message = map<'messageCreate'>('MESSAGE_CREATE', {
    id: 'm1',
    channel_id: 'c1',
    embeds: [{ footer: { text: 'f', icon_url: 'https://x' } }],
    components: [{ type: 1, components: [{ type: 2, custom_id: 'go' }] }],
  });

  assert.equal(message.embeds[0].footer?.iconUrl, 'https://x');
  assert.deepEqual(message.components, [
    { type: 1, components: [{ type: 2, customId: 'go' }] },
  ]);
});

test('interactionCreate maps the user, member, options and resolved objects', () => {
  const i = map<'interactionCreate'>('INTERACTION_CREATE', {
    id: 'i1',
    application_id: 'a1',
    type: 2,
    token: 't',
    guild_id: 'g1',
    channel: { id: 'c1' },
    member: { ...member, permissions: '8' },
    app_permissions: '2048',
    data: {
      id: 'cmd1',
      name: 'kick',
      type: 1,
      options: [{ name: 'who', type: 6, value: 'u2' }],
      resolved: {
        users: { u2: { id: 'u2', username: 'bob' } },
        members: { u2: { roles: [] } },
      },
    },
  });

  assert.equal(i.user.id, 'u1');
  assert.equal(i.member?.guildId, 'g1');
  assert.equal(i.memberPermissions, '8');
  assert.equal(i.channelId, 'c1');
  assert.equal(i.data.commandId, 'cmd1');
  assert.equal(i.data.options[0].value, 'u2');
  assert.equal(i.data.resolved.users.u2.username, 'bob');
  assert.equal(i.data.resolved.members.u2.user.id, 'u2');
  assert.equal(i.data.resolved.members.u2.guildId, 'g1');
});

test('modal submits collect inputs by custom id', () => {
  const i = map<'interactionCreate'>('INTERACTION_CREATE', {
    id: 'i1',
    application_id: 'a1',
    type: 5,
    token: 't',
    user: { id: 'u1', username: 'ann' },
    data: {
      custom_id: 'form',
      components: [
        { type: 1, components: [{ type: 4, custom_id: 'name', value: 'Ann' }] },
        { type: 18, component: { type: 3, custom_id: 'pick', values: ['a'] } },
      ],
    },
  });

  assert.equal(i.guildId, null);
  assert.equal(i.member, null);
  assert.equal(i.user.id, 'u1');
  assert.deepEqual(i.data.fields, { name: 'Ann', pick: ['a'] });
});

test('threads, scheduled events, automod, entitlements and poll votes are typed', () => {
  const thread = map<'threadCreate'>('THREAD_CREATE', {
    id: 't1',
    guild_id: 'g1',
    parent_id: 'c1',
    name: 'help',
    type: 11,
    thread_metadata: { archived: false, auto_archive_duration: 1440 },
    member: { user_id: 'b1', join_timestamp: 'now' },
  });
  const sync = map<'threadListSync'>('THREAD_LIST_SYNC', {
    guild_id: 'g1',
    threads: [{ id: 't1', name: 'help', type: 11 }],
    members: [{ id: 't1', user_id: 'b1' }],
  });
  const event = map<'guildScheduledEventCreate'>(
    'GUILD_SCHEDULED_EVENT_CREATE',
    {
      id: 'e1',
      guild_id: 'g1',
      name: 'Launch',
      scheduled_start_time: '2026-12-01',
      status: 1,
      entity_type: 3,
      entity_metadata: { location: 'Online' },
    },
  );
  const execution = map<'autoModerationActionExecution'>(
    'AUTO_MODERATION_ACTION_EXECUTION',
    {
      guild_id: 'g1',
      rule_id: 'r1',
      rule_trigger_type: 1,
      action: { type: 3, metadata: { duration_seconds: 60 } },
      user_id: 'u1',
      content: 'bad',
      matched_keyword: 'bad',
    },
  );
  const entitlement = map<'entitlementCreate'>('ENTITLEMENT_CREATE', {
    id: 'en1',
    sku_id: 's1',
    application_id: 'a1',
    user_id: 'u1',
    type: 8,
  });
  const vote = map<'messagePollVoteAdd'>('MESSAGE_POLL_VOTE_ADD', {
    user_id: 'u1',
    channel_id: 'c1',
    message_id: 'm1',
    answer_id: 2,
  });

  assert.equal(thread.metadata.autoArchiveDuration, 1440);
  assert.equal(thread.member?.threadId, 't1');
  assert.equal(thread.member?.guildId, 'g1');
  assert.equal(sync.threads[0].guildId, 'g1');
  assert.equal(sync.members[0].guildId, 'g1');
  assert.equal(event.location, 'Online');
  assert.equal(execution.action.metadata.durationSeconds, 60);
  assert.equal(execution.matchedKeyword, 'bad');
  assert.equal(entitlement.guildId, null);
  assert.equal(entitlement.endsAt, null);
  assert.deepEqual(vote, {
    userId: 'u1',
    channelId: 'c1',
    messageId: 'm1',
    guildId: null,
    answerId: 2,
  });
});

test('every event type except raw has a dispatch mapping', () => {
  for (const event of ALL_EVENTS) {
    assert.ok(dispatchNamesFor([event]).size > 0, event);
  }

  assert.equal(toEvent({ t: 'SOUNDBOARD_SOUNDS', s: 0, d: {} }), undefined);
});
