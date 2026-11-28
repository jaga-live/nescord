import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { Logger } from '@nescord/rest';
import { GuildMemberDto, type GatewayPacket } from '@nescord/ws';
import IORedis from 'ioredis';
import { MongoClient, type Db } from 'mongodb';
import { createClient } from 'redis';
import { createBot, type Bot, type BotOptions } from '../bot';
import type { Dispatcher } from '../dispatcher';
import { mongo } from './mongo-store';
import { redis } from './redis-store';
import { memory, RESOURCE_NAMES, type StoreFactory } from './resource-cache';

// The same bot flows on every store: events, REST reads, hand edits and TTLs.
// Memory always runs; Redis and MongoDB need REDIS_URL and MONGO_URL
// (`npm run test:stores` provides them).
const { REDIS_URL, MONGO_URL } = process.env;
const remoteSkip =
  !REDIS_URL || !MONGO_URL ? 'set REDIS_URL and MONGO_URL' : false;
const silent: Logger = { info() {}, warn() {}, error() {} };
const connectRedis = () => createClient({ url: REDIS_URL }).connect();
let nodeRedis: Awaited<ReturnType<typeof connectRedis>>;
let ioredis: IORedis;
let mongoClient: MongoClient;
let db: Db;
let discord: Server;
let discordUrl: string;
const calls: string[] = [];
const user = (id: string) => ({ id, username: `user${id}` });

function route(method: string, path: string): [number, unknown] {
  let m: RegExpMatchArray | null;

  if ((m = path.match(/^\/guilds\/g1\/members\/(\w+)$/))) {
    return m[1] === 'gone'
      ? [404, { code: 10007, message: 'Unknown Member' }]
      : [
          200,
          {
            user: user(m[1]),
            roles: [],
            nick: method === 'PATCH' ? 'edited' : null,
          },
        ];
  }

  if (path === '/guilds/g1') {
    return [200, { id: 'g1', name: 'From REST', owner_id: '1' }];
  }

  if (path === '/guilds/g1/channels') {
    return [
      200,
      [
        { id: 'c8', name: 'listed', type: 0 },
        { id: 'c9', name: 'two', type: 0 },
      ],
    ];
  }

  if (path === '/guilds/g1/roles') {
    return [200, [{ id: 'r1', name: 'mod', permissions: '8' }]];
  }

  if ((m = path.match(/^\/users\/(\w+)$/))) {
    return [200, user(m[1])];
  }

  if ((m = path.match(/^\/guilds\/g1\/bans\/(\w+)$/))) {
    return m[1] === 'banned'
      ? [200, { user: user('banned'), reason: 'spam' }]
      : [404, { code: 10026, message: 'Unknown Ban' }];
  }

  if (path === '/guilds/g1/audit-logs') {
    return [
      200,
      {
        audit_log_entries: [
          { id: '1300000000000000001', action_type: 20, user_id: '1' },
        ],
        users: [],
        webhooks: [],
      },
    ];
  }

  return [404, { code: 0, message: 'Unknown route' }];
}

before(async () => {
  discord = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const path = new URL(req.url!, 'http://x').pathname.replace(
        /^\/api\/v10/,
        '',
      );
      const [status, body] = route(req.method!, path);

      calls.push(`${req.method} ${path}`);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => discord.listen(0, '127.0.0.1', resolve));
  discordUrl = `http://127.0.0.1:${(discord.address() as AddressInfo).port}`;

  if (!remoteSkip) {
    nodeRedis = await connectRedis();
    ioredis = new IORedis(REDIS_URL!);
    mongoClient = await new MongoClient(MONGO_URL!).connect();
    db = mongoClient.db(`nescord_flows_${process.pid}`);
  }
});

after(async () => {
  await new Promise<void>((resolve) => discord.close(() => resolve()));

  if (!remoteSkip) {
    await db.dropDatabase();
    await mongoClient.close();
    await nodeRedis.close();
    ioredis.disconnect();
  }
});

const backends: Array<[string, () => StoreFactory, string | false]> = [
  ['memory', () => memory(), false],
  [
    'redis (node-redis)',
    () => redis({ client: nodeRedis, prefix: `t:${randomUUID()}:` }),
    remoteSkip,
  ],
  [
    'redis (ioredis)',
    () => redis({ client: ioredis, prefix: `t:${randomUUID()}:` }),
    remoteSkip,
  ],
  [
    'mongo',
    () => mongo({ db, collectionPrefix: `t${randomUUID().slice(0, 8)}_` }),
    remoteSkip,
  ],
];
const allOn = Object.fromEntries(RESOURCE_NAMES.map((name) => [name, true]));
const only = { cacheOnly: true };
const fetches = (path: string) => calls.filter((c) => c === path).length;

async function push(b: Bot, ...packets: GatewayPacket[]) {
  const { dispatcher } = b as unknown as { dispatcher: Dispatcher };

  for (const packet of packets) {
    dispatcher.push(packet);
    await dispatcher.idle();
  }
}

const packet = (t: string, d: unknown): GatewayPacket => ({ t, s: 0, d });

for (const [label, store, skip] of backends) {
  const flow = (
    name: string,
    fn: (b: Bot) => Promise<void>,
    cache?: BotOptions['cache'],
  ) =>
    test(`${label}: ${name}`, { skip }, async () => {
      const b = createBot({
        token: 'test-token',
        role: 'all',
        logger: silent,
        split: { restUrl: discordUrl },
        cache: { store: store(), resources: allOn, ...cache },
      });

      await fn(b);
      await Promise.all(RESOURCE_NAMES.map((r) => b[resourceKey(r)].clear()));
      await b.stop();
    });

  flow('gateway events write, update and evict every resource', async (b) => {
    await push(
      b,
      packet('GUILD_CREATE', {
        id: 'g1',
        name: 'Flows',
        owner_id: '1',
        roles: [{ id: 'r1', name: 'mod', permissions: '8' }],
        channels: [{ id: 'c1', name: 'general', type: 0 }],
        threads: [],
        members: [{ user: user('1'), roles: ['r1'] }],
        voice_states: [{ user_id: '1', channel_id: 'v1', session_id: 's' }],
      }),
    );
    assert.equal((await b.guilds.get('g1', only))?.name, 'Flows');
    assert.equal((await b.channels.get('c1', only))?.name, 'general');
    assert.equal((await b.roles.get('g1', 'r1', only))?.name, 'mod');
    assert.deepEqual((await b.members.get('g1', '1', only))?.roles, ['r1']);
    assert.equal((await b.users.get('1', only))?.username, 'user1');
    assert.equal((await b.voiceStates.get('g1', '1', only))?.channelId, 'v1');

    await push(
      b,
      packet('GUILD_UPDATE', { id: 'g1', name: 'Renamed', owner_id: '1' }),
      packet('CHANNEL_UPDATE', {
        id: 'c1',
        guild_id: 'g1',
        name: 'chat',
        type: 0,
      }),
      packet('GUILD_ROLE_CREATE', {
        guild_id: 'g1',
        role: { id: 'r2', name: 'new' },
      }),
      packet('GUILD_MEMBER_ADD', {
        guild_id: 'g1',
        user: user('2'),
        roles: [],
      }),
      packet('GUILD_MEMBER_UPDATE', {
        guild_id: 'g1',
        user: user('1'),
        roles: [],
        nick: 'boss',
      }),
      packet('VOICE_STATE_UPDATE', {
        guild_id: 'g1',
        user_id: '1',
        channel_id: null,
        session_id: 's',
      }),
      packet('GUILD_BAN_ADD', { guild_id: 'g1', user: user('2') }),
      packet('GUILD_AUDIT_LOG_ENTRY_CREATE', {
        id: '1300000000000000000',
        guild_id: 'g1',
        action_type: 22,
        user_id: '1',
        target_id: '2',
      }),
      packet('USER_UPDATE', { id: '1', username: 'renamed' }),
    );
    assert.equal((await b.guilds.get('g1', only))?.name, 'Renamed');
    assert.equal((await b.channels.get('c1', only))?.name, 'chat');
    assert.equal(
      await b.roles.list('g1', only),
      null,
      'role events evict the list',
    );
    assert.equal((await b.members.get('g1', '1', only))?.nick, 'boss');
    assert.equal(
      await b.members.get('g1', '2', only),
      null,
      'banned member evicted',
    );
    assert.equal((await b.bans.get('g1', '2', only))?.user.id, '2');
    assert.equal(
      (await b.auditLogs.get('g1', '1300000000000000000'))?.targetId,
      '2',
    );
    assert.equal(await b.voiceStates.get('g1', '1', only), null, 'left voice');
    assert.equal((await b.users.get('1', only))?.username, 'renamed');

    await push(
      b,
      packet('MESSAGE_CREATE', {
        id: 'm1',
        channel_id: 'c1',
        guild_id: 'g1',
        content: 'hi',
        author: user('3'),
        member: { roles: [] },
      }),
      packet('MESSAGE_CREATE', {
        id: 'm2',
        channel_id: 'c1',
        content: 'dm',
        author: user('3'),
      }),
      packet('INTERACTION_CREATE', {
        id: 'i1',
        application_id: 'a',
        type: 2,
        token: 't',
        guild_id: 'g1',
        member: { user: user('4'), roles: [], permissions: '8' },
        data: {
          id: 'x',
          name: 'x',
          type: 1,
          resolved: { users: { 5: user('5') } },
        },
      }),
    );
    assert.equal((await b.messages.get('c1', 'm1', only))?.content, 'hi');
    assert.equal((await b.members.get('g1', '3', only))?.id, '3');
    assert.equal(
      (await b.members.get('g1', '4', only))?.permissions,
      undefined,
    );
    assert.equal((await b.users.get('5', only))?.username, 'user5');

    await push(
      b,
      packet('MESSAGE_DELETE', { id: 'm1', channel_id: 'c1' }),
      packet('MESSAGE_DELETE_BULK', { ids: ['m2'], channel_id: 'c1' }),
      packet('CHANNEL_DELETE', { id: 'c1', guild_id: 'g1', type: 0 }),
      packet('GUILD_BAN_REMOVE', { guild_id: 'g1', user: user('2') }),
      packet('GUILD_MEMBER_REMOVE', { guild_id: 'g1', user: user('3') }),
    );
    assert.equal(await b.messages.get('c1', 'm1', only), null);
    assert.equal(await b.messages.get('c1', 'm2', only), null);
    assert.equal(await b.channels.get('c1', only), null);
    assert.equal(await b.bans.get('g1', '2', only), null);
    assert.equal(await b.members.get('g1', '3', only), null);

    await push(b, packet('GUILD_DELETE', { id: 'g1', unavailable: true }));
    assert.ok(await b.guilds.get('g1', only), 'an outage keeps the cache');

    await push(
      b,
      packet('GUILD_BAN_ADD', { guild_id: 'g1', user: user('6') }),
      packet('GUILD_DELETE', { id: 'g1' }),
    );
    assert.equal(await b.guilds.get('g1', only), null);
    assert.equal(await b.members.get('g1', '1', only), null);
    assert.equal(await b.bans.get('g1', '6', only), null);
    assert.equal(await b.auditLogs.get('g1', '1300000000000000000'), null);
  });

  flow(
    'REST reads cache their results; force, cacheOnly and 404',
    async (b) => {
      const member = 'GET /guilds/g1/members/7';
      const start = fetches(member);

      assert.equal((await b.members.get('g1', '7'))?.id, '7');
      assert.equal((await b.members.get('g1', '7'))?.id, '7');
      assert.equal(fetches(member), start + 1, 'second read is a cache hit');

      await b.members.get('g1', '7', { force: true });
      assert.equal(fetches(member), start + 2, 'force asks Discord');

      assert.equal(await b.members.get('g1', '8', only), null);
      assert.equal(
        fetches('GET /guilds/g1/members/8'),
        0,
        'cacheOnly never calls',
      );

      const gone = 'GET /guilds/g1/members/gone';
      const goneStart = fetches(gone);

      assert.equal(await b.members.get('g1', 'gone'), null);
      assert.equal(await b.members.get('g1', 'gone'), null);
      assert.equal(fetches(gone), goneStart + 2, 'a 404 is not cached');

      assert.equal((await b.guilds.get('g1'))?.name, 'From REST');
      assert.equal((await b.roles.list('g1'))?.length, 1);
      assert.equal((await b.users.get('7'))?.username, 'user7');
      assert.equal((await b.bans.get('g1', 'banned'))?.reason, 'spam');
      assert.equal(await b.bans.get('g1', 'clean'), null);

      await b.channels.list('g1');
      assert.equal(
        (await b.channels.get('c9', only))?.name,
        'two',
        'lists cache each item',
      );

      await b.auditLogs.list('g1');
      assert.equal(
        (await b.auditLogs.get('g1', '1300000000000000001'))?.actionType,
        20,
      );

      await b.members.edit('g1', '7', { nick: 'edited' });
      assert.equal(
        (await b.members.get('g1', '7', only))?.nick,
        'edited',
        'write-through',
      );
    },
  );

  flow('hand edits: remember, forget, clear and forgetGuild', async (b) => {
    const member = new GuildMemberDto({
      guild_id: 'g1',
      user: user('1'),
      roles: ['r1'],
    });

    await b.members.remember({ ...member, nick: 'by hand' });
    await b.members.remember(
      new GuildMemberDto({ guild_id: 'g1', user: user('2') }),
    );
    await b.members.remember(
      new GuildMemberDto({ guild_id: 'g2', user: user('1') }),
    );
    assert.equal((await b.members.get('g1', '1', only))?.nick, 'by hand');

    // DTOs carry `permissions: undefined`; every store drops it the same way.
    assert.equal(
      'permissions' in (await b.members.get('g1', '2', only))!,
      false,
    );

    await b.members.forget('g1', '1');
    assert.equal(await b.members.get('g1', '1', only), null);

    await b.members.forgetGuild('g1');
    assert.equal(await b.members.get('g1', '2', only), null);
    assert.ok(await b.members.get('g2', '1', only), 'other guilds stay');

    await b.roles.remember('g1', []);
    assert.deepEqual(await b.roles.list('g1', only), []);

    await b.members.clear();
    assert.equal(await b.members.get('g2', '1', only), null);
    assert.deepEqual(
      await b.roles.list('g1', only),
      [],
      'clear is per resource',
    );
  });

  flow(
    'each resource keeps its own ttl',
    async (b) => {
      await push(
        b,
        packet('GUILD_MEMBER_ADD', {
          guild_id: 'g1',
          user: user('1'),
          roles: [],
        }),
        packet('GUILD_UPDATE', { id: 'g1', name: 'Stays', owner_id: '1' }),
      );
      assert.ok(await b.members.get('g1', '1', only));
      await new Promise((resolve) => setTimeout(resolve, 600));
      assert.equal(
        await b.members.get('g1', '1', only),
        null,
        'member expired',
      );
      assert.equal((await b.guilds.get('g1', only))?.name, 'Stays');
    },
    { resources: { ...allOn, member: { ttl: 200 } } },
  );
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
