import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { Logger } from '@nescord/rest';
import type { GatewayPacket } from '@nescord/ws';
import IORedis from 'ioredis';
import { MongoClient, type Db } from 'mongodb';
import { createClient } from 'redis';
import { createBot, type Bot } from '../bot';
import type { Dispatcher } from '../dispatcher';
import { memory, RESOURCE_NAMES, type StoreFactory } from './resource-cache';
import { mongo, MongoStore } from './mongo-store';
import { redis, RedisStore } from './redis-store';
import { runCacheStoreConformance } from './store-conformance';

// Run with `npm run test:stores`, which starts throwaway containers. Without
// REDIS_URL and MONGO_URL these tests are skipped.
const { REDIS_URL, MONGO_URL } = process.env;
const skip = !REDIS_URL || !MONGO_URL ? 'set REDIS_URL and MONGO_URL' : false;
const it = (name: string, fn: () => Promise<void>) => test(name, { skip }, fn);
const connectRedis = () => createClient({ url: REDIS_URL }).connect();
let nodeRedis: Awaited<ReturnType<typeof connectRedis>>;
let ioredis: IORedis;
let mongoClient: MongoClient;
let db: Db;

before(async () => {
  if (skip) {
    return;
  }

  nodeRedis = await connectRedis();
  ioredis = new IORedis(REDIS_URL!);
  mongoClient = await new MongoClient(MONGO_URL!).connect();
  db = mongoClient.db(`nescord_test_${process.pid}`);
});

after(async () => {
  if (skip) {
    return;
  }

  await db.dropDatabase();
  await mongoClient.close();
  await nodeRedis.close();
  ioredis.disconnect();
});

const ns = () => `test:${randomUUID()}:`;

runCacheStoreConformance('RedisStore (node-redis)', {
  test: it,
  create: () => new RedisStore({ client: nodeRedis, namespace: ns() }),
});

runCacheStoreConformance('RedisStore (ioredis)', {
  test: it,
  create: () => new RedisStore({ client: ioredis, namespace: ns() }),
});

runCacheStoreConformance('MongoStore', {
  test: it,
  create: () => new MongoStore({ db, collection: `c_${randomUUID()}` }),
});

it('RedisStore: one JSON string per key with a native TTL', async () => {
  const namespace = ns();
  const store = new RedisStore({ client: nodeRedis, namespace, ttl: '1h' });

  await store.set('g1:u1', { nick: 'a' });
  await store.set('forever', 1, { ttl: 0 });

  assert.equal(await nodeRedis.get(`${namespace}g1:u1`), '{"nick":"a"}');
  assert.ok((await nodeRedis.pTTL(`${namespace}g1:u1`)) > 3_500_000);
  assert.equal(await nodeRedis.pTTL(`${namespace}forever`), -1);
  await store.clear();
});

it('RedisStore: node-redis and ioredis read each other', async () => {
  const namespace = ns();
  const a = new RedisStore({ client: nodeRedis, namespace });
  const b = new RedisStore({ client: ioredis, namespace });
  const value = { id: '1', roles: ['a'], nested: { ok: true } };

  await a.set('k', value);
  assert.deepEqual(await b.get('k'), value);
  await b.setMany([['m', 2]]);
  assert.deepEqual([...(await a.getMany(['k', 'm'])).keys()], ['k', 'm']);
  await a.clear();
});

it('RedisStore: clear pages through SCAN and leaves other namespaces', async () => {
  const mine = new RedisStore({ client: ioredis, namespace: ns() });
  const other = new RedisStore({ client: ioredis, namespace: ns() });
  const keys = Array.from({ length: 2_500 }, (_, i) => `g1:${i}`);

  await mine.setMany(keys.map((k) => [k, 1] as const));
  await mine.set('g2:1', 2);
  await other.set('g1:1', 3);
  await mine.clear('g1:');

  assert.equal((await mine.getMany(keys)).size, 0);
  assert.equal(await mine.get('g2:1'), 2);
  assert.equal(await other.get('g1:1'), 3);
  await mine.clear();
  await other.clear();
});

it('redis(): one namespace per resource under the prefix', async () => {
  const prefix = ns();
  const factory = redis({ client: nodeRedis, prefix });
  const members = factory('member', { ttl: 0, max: 10 });
  const roles = factory('role', { ttl: 0, max: 10 });

  await members.set('g1', 'm');
  await roles.set('g1', 'r');
  assert.equal(await nodeRedis.get(`${prefix}member:g1`), '"m"');
  await members.clear();
  assert.equal(await roles.get('g1'), 'r');
  await roles.clear();
});

it('MongoStore: documents, TTL index and soft expiry', async () => {
  const name = `c_${randomUUID()}`;
  let now = Date.now();
  const store = new MongoStore({ db, collection: name, now: () => now });

  await store.set('g1:u1', { nick: 'a' }, { ttl: '1m' });
  await store.set('forever', 1);

  const docs = await db.collection(name).find().sort({ _id: 1 }).toArray();

  assert.deepEqual(docs[0], { _id: 'forever', v: '1' });
  assert.equal(docs[1]._id, 'g1:u1');
  assert.equal(docs[1].v, '{"nick":"a"}');
  assert.equal(docs[1].exp.getTime(), now + 60_000);

  const ttl = (await db.collection(name).indexes()).find(
    (index) => index.name === 'nescord_exp_ttl',
  );

  assert.deepEqual(ttl?.key, { exp: 1 });
  assert.equal(ttl?.expireAfterSeconds, 0);

  // Past `exp` but not yet removed by MongoDB's TTL monitor: reads skip it.
  now += 61_000;
  assert.equal(await store.get('g1:u1'), undefined);
  assert.equal(await store.delete('g1:u1'), false);
  assert.equal(await store.get('forever'), 1);
});

it('MongoStore: clear(prefix) is an index scan on _id', async () => {
  const name = `c_${randomUUID()}`;
  const store = new MongoStore({ db, collection: name });

  await store.setMany(
    Array.from({ length: 50 }, (_, i) => [`g${i % 5}:${i}`, i] as const),
  );

  const plan = await db
    .collection(name)
    .find({ _id: { $regex: '^g1:' } } as object)
    .explain();

  assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /IXSCAN|IDHACK/);
  await store.clear('g1:');
  assert.equal(await db.collection(name).countDocuments(), 40);
});

const silent: Logger = { info() {}, warn() {}, error() {} };
const allOn = Object.fromEntries(RESOURCE_NAMES.map((name) => [name, true]));

function bot(store: StoreFactory): Bot {
  return createBot({
    token: 'test-token',
    role: 'worker',
    logger: silent,
    cache: { store, resources: allOn },
  });
}

// One at a time: events have no ordering, so pushing them together lets a
// slower store apply them in a different order.
async function push(b: Bot, packets: GatewayPacket[]) {
  const { dispatcher } = b as unknown as { dispatcher: Dispatcher };

  for (const packet of packets) {
    dispatcher.push(packet);
    await dispatcher.idle();
  }
}

const user = (id: string, username: string) => ({ id, username });
const packets: GatewayPacket[] = [
  {
    t: 'GUILD_CREATE',
    s: 0,
    d: {
      id: 'g1',
      name: 'Parity',
      owner_id: '1',
      features: ['COMMUNITY'],
      roles: [{ id: 'r1', name: 'mod', permissions: '8', color: 0 }],
      channels: [{ id: 'c1', name: 'general', type: 0, topic: null }],
      threads: [],
      members: [
        { user: user('1', 'ann'), roles: ['r1'], joined_at: '2026-01-01' },
        { user: user('2', 'bob'), roles: [], nick: 'bobby' },
      ],
      voice_states: [{ user_id: '2', channel_id: 'c1', session_id: 's' }],
    },
  },
  {
    t: 'MESSAGE_CREATE',
    s: 0,
    d: {
      id: 'm1',
      channel_id: 'c1',
      guild_id: 'g1',
      content: 'héllo 🙂',
      author: user('3', 'cat'),
      member: { roles: ['r1'] },
      embeds: [{ title: 'x', footer: { text: 'y', icon_url: 'z' } }],
    },
  },
  { t: 'GUILD_BAN_ADD', s: 0, d: { guild_id: 'g1', user: user('4', 'dan') } },
  {
    t: 'GUILD_AUDIT_LOG_ENTRY_CREATE',
    s: 0,
    d: {
      id: '1300000000000000000',
      guild_id: 'g1',
      action_type: 22,
      user_id: '1',
      target_id: '4',
      changes: [{ key: 'nick', new_value: 'x' }],
    },
  },
  {
    t: 'GUILD_MEMBER_UPDATE',
    s: 0,
    d: { guild_id: 'g1', user: user('1', 'ann'), roles: [], nick: 'boss' },
  },
  { t: 'GUILD_ROLE_UPDATE', s: 0, d: { guild_id: 'g1', role: { id: 'r1' } } },
];

async function snapshot(b: Bot) {
  const only = { cacheOnly: true };

  return {
    guild: await b.guilds.get('g1', only),
    channel: await b.channels.get('c1', only),
    roles: await b.roles.list('g1', only),
    members: await Promise.all(
      ['1', '2', '3'].map((id) => b.members.get('g1', id, only)),
    ),
    users: await Promise.all(
      ['1', '2', '3'].map((id) => b.users.get(id, only)),
    ),
    message: await b.messages.get('c1', 'm1', only),
    ban: await b.bans.get('g1', '4', only),
    audit: await b.auditLogs.get('g1', '1300000000000000000'),
    voice: await b.voiceStates.get('g1', '2', only),
  };
}

it('memory, Redis and MongoDB hold exactly the same data after the same events', async () => {
  const stores: Record<string, StoreFactory> = {
    memory: memory(),
    'redis (node-redis)': redis({ client: nodeRedis, prefix: ns() }),
    'redis (ioredis)': redis({ client: ioredis, prefix: ns() }),
    mongo: mongo({ db, collectionPrefix: `p${randomUUID()}_` }),
  };
  const snapshots: Record<string, unknown> = {};

  for (const [name, store] of Object.entries(stores)) {
    const b = bot(store);

    await push(b, packets);
    snapshots[name] = await snapshot(b);
    await Promise.all(RESOURCE_NAMES.map((r) => b[resourceKey(r)].clear()));
    await b.stop();
  }

  const expected = snapshots.memory as Awaited<ReturnType<typeof snapshot>>;

  assert.equal(expected.guild?.name, 'Parity');
  assert.equal(expected.roles, null, 'role update evicts the list');
  assert.equal(expected.members[0]?.nick, 'boss');
  assert.equal(expected.members[2]?.roles[0], 'r1');
  assert.equal(expected.users[2]?.username, 'cat');
  assert.equal(expected.message?.content, 'héllo 🙂');
  assert.equal(expected.ban?.user.username, 'dan');
  assert.equal(expected.audit?.createdAt, 1_730_014_552_832);
  assert.equal(expected.voice?.channelId, 'c1');
  assert.equal(expected.voice?.member, null);

  for (const [name, value] of Object.entries(snapshots)) {
    assert.deepEqual(value, expected, `${name} differs from memory`);
  }
});

for (const [label, factory] of [
  ['Redis', () => redis({ client: ioredis, prefix: ns() })],
  ['MongoDB', () => mongo({ db, collectionPrefix: `p${randomUUID()}_` })],
] as const) {
  it(`two workers share one ${label} cache`, async () => {
    const store = factory();
    const a = bot(store);
    const b = bot(store);

    await push(a, packets);

    const fromA = await snapshot(a);

    assert.deepEqual(await snapshot(b), fromA);

    await b.members.forget('g1', '1');
    assert.equal(await a.members.get('g1', '1', { cacheOnly: true }), null);
    await Promise.all(RESOURCE_NAMES.map((r) => a[resourceKey(r)].clear()));
    await Promise.all([a.stop(), b.stop()]);
  });
}

function resourceKey(name: (typeof RESOURCE_NAMES)[number]) {
  const keys = {
    guild: 'guilds',
    channel: 'channels',
    role: 'roles',
    member: 'members',
    user: 'users',
    message: 'messages',
    auditLog: 'auditLogs',
    ban: 'bans',
    voiceState: 'voiceStates',
  } as const;

  return keys[name];
}
