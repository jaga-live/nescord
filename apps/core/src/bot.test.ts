import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { RestProxy, type Logger } from '@nescord/rest';
import { EventType, HttpForwarder, type GatewayPacket } from '@nescord/ws';
import { createBot } from './bot';
import { memory, type StoreFactory } from './cache/resource-cache';
import { scopeStore } from './cache/scoped-store';
import { Dispatcher } from './dispatcher';

const silent: Logger = { info() {}, warn() {}, error() {} };
// Worker bots need a store that is not process-local; this one behaves like
// memory but says it is shared, for tests that never run two workers.
const sharedMemory: StoreFactory = (resource, limits) =>
  Object.assign(scopeStore(memory()(resource, limits), resource), {
    local: false,
  });

interface Call {
  method: string;
  path: string;
  auth?: string;
  body?: any;
}

let discord: Server;
let discordUrl: string;
const calls: Call[] = [];
let messageSeq = 0;

function routes(method: string, path: string, body: any): [number, unknown] {
  let m: RegExpMatchArray | null;

  if (method === 'GET' && (m = path.match(/^\/channels\/(\w+)$/))) {
    return [200, { id: m[1], guild_id: 'g1', name: 'general', type: 0 }];
  }

  if ((m = path.match(/^\/guilds\/g1\/members\/(\w+)$/))) {
    if (m[1] === 'missing') {
      return [404, { message: 'Unknown Member', code: 10007 }];
    }

    if (method === 'GET') {
      return [
        200,
        { user: { id: m[1], username: `user${m[1]}` }, roles: [], nick: null },
      ];
    }

    if (method === 'PATCH') {
      return [
        200,
        {
          user: { id: m[1], username: `user${m[1]}` },
          roles: [],
          nick: body.nick,
        },
      ];
    }
  }

  if (method === 'GET' && path === '/users/@me') {
    return [200, { id: 'bot', username: 'bot' }];
  }

  if (method === 'GET' && path === '/applications/@me') {
    return [200, { id: 'app', approximate_guild_count: 1234 }];
  }

  if (method === 'GET' && path === '/guilds/g1/roles') {
    return [200, [{ id: 'r1', name: 'mod' }]];
  }

  if (method === 'PUT' && path.startsWith('/guilds/g1/members/')) {
    return [204, undefined];
  }

  if (method === 'POST' && (m = path.match(/^\/channels\/(\w+)\/messages$/))) {
    return [
      200,
      {
        id: `m${++messageSeq}`,
        channel_id: m[1],
        content: body.content,
        author: { id: 'bot', username: 'bot' },
      },
    ];
  }

  return [404, { message: 'Unknown route', code: 0 }];
}

before(async () => {
  discord = createServer((req, res) => {
    const chunks: Buffer[] = [];

    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const path = new URL(req.url!, 'http://x').pathname.replace(
        /^\/api\/v10/,
        '',
      );
      const raw = Buffer.concat(chunks).toString();
      const body = raw ? JSON.parse(raw) : undefined;

      calls.push({
        method: req.method!,
        path,
        auth: req.headers.authorization,
        body,
      });
      const [status, payload] = routes(req.method!, path, body);

      res.writeHead(
        status,
        payload === undefined ? {} : { 'content-type': 'application/json' },
      );
      res.end(payload === undefined ? undefined : JSON.stringify(payload));
    });
  });
  await new Promise<void>((resolve) => discord.listen(0, '127.0.0.1', resolve));
  discordUrl = `http://127.0.0.1:${(discord.address() as AddressInfo).port}`;
});

after(() => new Promise<void>((resolve) => discord.close(() => resolve())));

const count = (method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path).length;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const counts = (forwarder: HttpForwarder) => {
  const { sent, dropped, queued } = forwarder.stats();

  return { sent, dropped, queued };
};

async function until(check: () => boolean, ms = 3000) {
  const end = Date.now() + ms;

  while (!check()) {
    if (Date.now() > end) {
      throw new Error('timed out waiting');
    }

    await sleep(10);
  }
}

// `proxyUrl` makes RestClient use `${url}/api`, which is how the fake server is reached.
const bot = (options: Partial<Parameters<typeof createBot>[0]> = {}) =>
  createBot({
    token: 'test-token',
    role: 'worker',
    logger: silent,
    ...options,
    split: { restUrl: discordUrl, ...options.split },
  });

test('get is cache-first; force refetches; 404 resolves to null', async () => {
  const b = bot();
  const path = '/guilds/g1/members/1';
  const first = await b.members.get('g1', '1');

  assert.equal(first?.user.username, 'user1');
  assert.equal(first?.guildId, 'g1');
  await b.members.get('g1', '1');
  assert.equal(count('GET', path), 1);

  await b.members.get('g1', '1', { force: true });
  assert.equal(count('GET', path), 2);

  assert.equal(await b.members.get('g1', '2', { cacheOnly: true }), null);
  assert.equal(await b.members.get('g1', 'missing'), null);
  await b.stop();
});

test('each resource has its own entry limit; max 0 turns caching off', async () => {
  const b = bot({
    cache: { resources: { member: { max: 2 }, channel: { max: 0 } } },
  });

  for (const id of ['10', '11', '12']) {
    await b.members.get('g1', id);
  }
  await b.members.get('g1', '12');
  await b.members.get('g1', '10');
  assert.equal(
    count('GET', '/guilds/g1/members/12'),
    1,
    'recent entry still cached',
  );
  assert.equal(
    count('GET', '/guilds/g1/members/10'),
    2,
    'oldest entry was evicted',
  );

  await b.channels.get('c9');
  await b.channels.get('c9');
  assert.equal(count('GET', '/channels/c9'), 2);
  assert.equal(b.channels.store, undefined);
  await b.stop();
});

test('mutations write through to the cache', async () => {
  const b = bot();

  await b.members.get('g1', '20');
  const edited = await b.members.edit('g1', '20', { nick: 'neo' });

  assert.equal(edited.nick, 'neo');
  assert.equal((await b.members.get('g1', '20'))?.nick, 'neo');
  assert.equal(count('GET', '/guilds/g1/members/20'), 1);

  await b.members.addRole('g1', '20', 'r1');
  await b.members.get('g1', '20');
  assert.equal(
    count('GET', '/guilds/g1/members/20'),
    2,
    'role change evicted the member',
  );

  const roles = await b.roles.list('g1');

  assert.equal(roles?.[0].guildId, 'g1');
  assert.equal((await b.roles.get('g1', 'r1'))?.name, 'mod');
  assert.equal(count('GET', '/guilds/g1/roles'), 1);
  await b.stop();
});

test('messages.send blocks mentions by default and returns a DTO', async () => {
  const b = bot();
  const sent = await b.messages.send('c1', 'hello @everyone');

  assert.equal(sent.content, 'hello @everyone');
  assert.equal(sent.channelId, 'c1');
  const post = calls
    .filter((c) => c.method === 'POST' && c.path === '/channels/c1/messages')
    .at(-1)!;

  assert.deepEqual(post.body.allowed_mentions, { parse: [] });
  assert.equal(post.auth, 'Bot test-token');
  await b.stop();
});

test('RestProxy forwards calls and the caller token to Discord', async () => {
  const proxy = new RestProxy({
    port: 0,
    host: '127.0.0.1',
    logger: silent,
    discord: { api: `${discordUrl}/api` },
  });
  const { port } = await proxy.listen();
  const b = createBot({
    token: 'worker-token',
    role: 'worker',
    logger: silent,
    split: { restUrl: `http://127.0.0.1:${port}` },
  });
  const channel = await b.channels.get('c42');

  assert.equal(channel?.name, 'general');
  const call = calls.filter((c) => c.path === '/channels/c42').at(-1)!;

  assert.equal(call.auth, 'Bot worker-token');
  assert.equal(
    await b.members.get('g1', 'missing'),
    null,
    '404 passes through the proxy',
  );

  await b.stop();
  await proxy.close();
});

test('RestProxy with a secret rejects callers that do not send it', async () => {
  const proxy = new RestProxy({
    port: 0,
    host: '127.0.0.1',
    token: 'proxy-token',
    secret: 's3cret',
    maxBodyBytes: 1024,
    logger: silent,
    discord: { api: `${discordUrl}/api` },
  });
  const { port } = await proxy.listen();
  const url = `http://127.0.0.1:${port}`;
  const worker = (secret?: string) =>
    createBot({
      token: 'ignored',
      role: 'worker',
      logger: silent,
      split: { restUrl: url, secret },
    });
  const trusted = worker('s3cret');
  const before = calls.length;

  assert.equal((await trusted.channels.get('c42'))?.name, 'general');
  assert.equal(calls.at(-1)!.auth, 'Bot proxy-token');

  for (const headers of [undefined, { 'x-nescord-secret': 'wrong' }]) {
    const res = await fetch(`${url}/api/v10/channels/c42`, { headers });

    assert.equal(res.status, 401);
  }

  const tooBig = await fetch(`${url}/api/v10/channels/c1/messages`, {
    method: 'POST',
    headers: { 'x-nescord-secret': 's3cret' },
    body: 'x'.repeat(2048),
  });

  assert.equal(tooBig.status, 413);
  assert.equal(calls.length, before + 1, 'rejected calls never reach Discord');

  await trusted.stop();
  await proxy.close();
});

test('split roles refuse to start without a secret', async () => {
  const saved = process.env.NESCORD_SECRET;

  delete process.env.NESCORD_SECRET;

  for (const role of ['gateway', 'worker', 'rest'] as const) {
    const b = createBot({ token: 't', role, logger: silent });

    await assert.rejects(() => b.start(), /needs split\.secret/);
  }

  if (saved !== undefined) {
    process.env.NESCORD_SECRET = saved;
  }
});

const message = (
  guildId: string,
  content: string,
  id = String(Math.random()),
): GatewayPacket => ({
  t: 'MESSAGE_CREATE',
  s: 0,
  d: {
    id,
    guild_id: guildId,
    channel_id: 'c1',
    content,
    author: { id: 'u1', username: 'u1' },
  },
});

test('split mode: gateway forwarder → worker handler → REST reply', async () => {
  const port = 38_000 + Math.floor(Math.random() * 1000);
  const b = createBot({
    token: 'test-token',
    role: 'worker',
    logger: silent,
    cache: { store: sharedMemory },
    split: { restUrl: discordUrl, workerPort: port, secret: 's3cret' },
  });

  b.on('messageCreate', (msg) =>
    msg.content === '!ping' ? b.messages.reply(msg, 'pong') : undefined,
  );
  await b.start();

  const forwarder = new HttpForwarder({
    url: `http://127.0.0.1:${port}/events`,
    secret: 's3cret',
    logger: silent,
  });
  const before = count('POST', '/channels/c1/messages');

  forwarder.push(message('g1', '!ping', 'p1'));
  await forwarder.flush();
  await until(() => count('POST', '/channels/c1/messages') === before + 1);
  const reply = calls.filter((c) => c.path === '/channels/c1/messages').at(-1)!;

  assert.equal(reply.body.content, 'pong');
  assert.equal(reply.body.message_reference.message_id, 'p1');
  assert.deepEqual(counts(forwarder), { sent: 1, dropped: 0, queued: 0 });

  const intruder = new HttpForwarder({
    url: `http://127.0.0.1:${port}/events`,
    secret: 'wrong',
    logger: silent,
  });

  intruder.push(message('g1', '!ping'));
  await intruder.flush();
  assert.equal(intruder.stats().dropped, 1, '401 is not retried');

  await b.stop();
});

test('forwarder retries until the worker comes up', async () => {
  const port = 39_000 + Math.floor(Math.random() * 1000);
  const forwarder = new HttpForwarder({
    url: `http://127.0.0.1:${port}/events`,
    secret: 's3cret',
    logger: silent,
    retries: 6,
    retryDelay: 50,
    maxRetryDelay: 200,
  });

  forwarder.push(message('g1', 'early'));

  const b = createBot({
    token: 't',
    role: 'worker',
    logger: silent,
    cache: { store: sharedMemory },
    split: { restUrl: discordUrl, workerPort: port, secret: 's3cret' },
  });
  const seen: string[] = [];

  b.on('messageCreate', (msg) => void seen.push(msg.content));
  await sleep(120);
  await b.start();

  await forwarder.flush();
  await until(() => seen.length === 1);
  assert.deepEqual(counts(forwarder), { sent: 1, dropped: 0, queued: 0 });
  await b.stop();
});

test('a slow handler does not hold up later events', async () => {
  const dispatcher = new Dispatcher(() => undefined, silent);
  const log: string[] = [];

  dispatcher.on('messageCreate', async (msg) => {
    if (msg.content === 'slow') {
      await sleep(50);
    }

    log.push(`${msg.guildId}:${msg.content}`);
  });

  dispatcher.push(message('a', 'slow'));
  dispatcher.push(message('a', 'second'));
  dispatcher.push(message('b', 'other'));
  assert.equal(dispatcher.size, 3);
  await dispatcher.idle();

  assert.deepEqual(log, ['a:second', 'b:other', 'a:slow']);
  assert.equal(dispatcher.size, 0);
});

test('forwarder caps its buffer and drops the oldest packets', async () => {
  const forwarder = new HttpForwarder({
    url: 'http://127.0.0.1:9/events',
    logger: silent,
    maxQueue: 5,
    retries: 0,
  });

  for (let i = 0; i < 8; i++) {
    forwarder.push(message('g1', String(i)));
  }

  assert.deepEqual(counts(forwarder), { sent: 0, dropped: 3, queued: 5 });
  await forwarder.flush();
  assert.deepEqual(counts(forwarder), { sent: 0, dropped: 8, queued: 0 });
});

test('a failing handler does not stop later events', async () => {
  const errors: unknown[] = [];
  const dispatcher = new Dispatcher(() => undefined, {
    ...silent,
    error: (_m, e) => void errors.push(e),
  });
  const seen: string[] = [];

  dispatcher.on('messageCreate', (msg) => {
    if (msg.content === 'boom') {
      throw new Error('boom');
    }

    seen.push(msg.content);
  });
  dispatcher.push(message('a', 'boom'));
  dispatcher.push(message('a', 'after'));
  await dispatcher.idle();
  assert.deepEqual(seen, ['after']);
  assert.equal(errors.length, 1);
});

test('raw handlers still get a packet the event mapper cannot read', async () => {
  const errors: string[] = [];
  const dispatcher = new Dispatcher(() => undefined, {
    ...silent,
    error: (m) => void errors.push(m),
  });
  const raw: string[] = [];
  let mapped = 0;

  dispatcher.on('raw', (packet) => void raw.push(packet.type));
  dispatcher.on('messageCreate', () => void mapped++);
  dispatcher.push({ t: 'MESSAGE_CREATE', s: 0, d: null });
  await dispatcher.idle();
  assert.deepEqual(raw, ['MESSAGE_CREATE']);
  assert.equal(mapped, 0);
  assert.deepEqual(errors, ['event mapping failed']);
});

test('the bot user is asked from Discord once and kept up to date', async () => {
  const b = bot();
  const before = count('GET', '/users/@me');
  const users = await Promise.all([1, 2, 3, 4, 5].map(() => b.users.me()));

  assert.deepEqual(
    users.map((u) => u?.username),
    ['bot', 'bot', 'bot', 'bot', 'bot'],
  );
  assert.equal(count('GET', '/users/@me') - before, 1);

  const { dispatcher } = b as unknown as { dispatcher: Dispatcher };

  dispatcher.push({
    t: 'USER_UPDATE',
    s: 0,
    d: { id: 'bot', username: 'renamed' },
  });
  await dispatcher.idle();
  assert.equal((await b.users.me())?.username, 'renamed');
  assert.equal(count('GET', '/users/@me') - before, 1);

  await b.users.me({ force: true });
  assert.equal(count('GET', '/users/@me') - before, 2);
  await b.stop();
});

test('gateway events update the cache before handlers run', async () => {
  const b = bot();
  const packet: GatewayPacket = {
    t: 'GUILD_MEMBER_UPDATE',
    s: 0,
    d: {
      guild_id: 'g1',
      user: { id: '30', username: 'fresh' },
      roles: ['r1'],
      nick: 'live',
    },
  };
  let seenInHandler: string | null | undefined;

  b.on('guildMemberUpdate', async () => {
    seenInHandler = (await b.members.get('g1', '30', { cacheOnly: true }))
      ?.nick;
  });
  (b as unknown as { dispatcher: Dispatcher }).dispatcher.push(packet);
  await (b as unknown as { dispatcher: Dispatcher }).dispatcher.idle();
  assert.equal(seenInHandler, 'live');
  assert.equal(count('GET', '/guilds/g1/members/30'), 0);
  await b.stop();
});

const push = async (b: ReturnType<typeof bot>, ...packets: GatewayPacket[]) => {
  const { dispatcher: d } = b as unknown as { dispatcher: Dispatcher };

  packets.forEach((p) => d.push(p));
  await d.idle();
};
const withUsers = { resources: { user: true, message: true } };

test('guildCreate seeds guild, channels, roles, members and users', async () => {
  const b = bot({ cache: withUsers });

  await push(b, {
    t: 'GUILD_CREATE',
    s: 0,
    d: {
      id: 'g9',
      name: 'Seeded',
      owner_id: '1',
      roles: [{ id: 'r9', name: 'mod', permissions: '8' }],
      channels: [{ id: 'c9', name: 'general', type: 0 }],
      threads: [],
      members: [{ user: { id: '91', username: 'ann' }, roles: ['r9'] }],
    },
  });

  const only = { cacheOnly: true };
  const guild = await b.guilds.get('g9', only);

  assert.equal(guild?.name, 'Seeded');
  assert.equal('members' in (guild ?? {}), false);
  assert.equal((await b.channels.get('c9', only))?.guildId, 'g9');
  assert.equal((await b.roles.get('g9', 'r9', only))?.name, 'mod');
  assert.deepEqual((await b.members.get('g9', '91', only))?.roles, ['r9']);
  assert.equal((await b.users.get('91', only))?.username, 'ann');

  await push(b, {
    t: 'GUILD_DELETE',
    s: 0,
    d: { id: 'g9', unavailable: true },
  });
  assert.ok(await b.guilds.get('g9', only), 'an outage keeps the cache');

  await push(b, { t: 'GUILD_DELETE', s: 0, d: { id: 'g9' } });
  assert.equal(await b.guilds.get('g9', only), null);
  assert.equal(await b.members.get('g9', '91', only), null);
  await b.stop();
});

test('messages and interactions cache their author, member and resolved users', async () => {
  const b = bot({ cache: withUsers });
  const only = { cacheOnly: true };

  await push(
    b,
    {
      t: 'MESSAGE_CREATE',
      s: 0,
      d: {
        id: 'm9',
        channel_id: 'c1',
        guild_id: 'g1',
        content: 'hi',
        author: { id: '92', username: 'bob' },
        member: { roles: ['r1'], nick: 'bobby' },
      },
    },
    {
      t: 'INTERACTION_CREATE',
      s: 0,
      d: {
        id: 'i1',
        application_id: 'a1',
        type: 2,
        token: 't',
        guild_id: 'g1',
        member: {
          user: { id: '93', username: 'cat' },
          roles: [],
          permissions: '8',
        },
        data: {
          id: 'cmd',
          name: 'x',
          type: 1,
          resolved: { users: { 94: { id: '94', username: 'dan' } } },
        },
      },
    },
  );

  assert.equal((await b.messages.get('c1', 'm9', only))?.content, 'hi');
  assert.equal((await b.members.get('g1', '92', only))?.nick, 'bobby');
  assert.equal((await b.users.get('92', only))?.username, 'bob');

  const member = await b.members.get('g1', '93', only);

  assert.equal(member?.user.username, 'cat');
  assert.equal(
    member?.permissions,
    undefined,
    'channel permissions are not cached',
  );
  assert.equal((await b.users.get('94', only))?.username, 'dan');
  await b.stop();
});

test('remember, forget and clear edit the cache by hand', async () => {
  const b = bot();
  const only = { cacheOnly: true };
  const member = await b.members.get('g1', '1');

  assert.ok(member);
  await b.members.remember({ ...member, nick: 'set by hand' });
  assert.equal((await b.members.get('g1', '1', only))?.nick, 'set by hand');

  await b.members.forget('g1', '1');
  assert.equal(await b.members.get('g1', '1', only), null);

  await b.roles.remember('g1', []);
  assert.deepEqual(await b.roles.list('g1', only), []);
  await b.roles.clear();
  assert.equal(await b.roles.list('g1', only), null);
  await b.stop();
});

test('an events filter still forwards the events that keep the cache fresh', () => {
  const b = bot({ events: [EventType.MessageCreate] });
  const events = (
    b as unknown as { gatewayEvents(): EventType[] }
  ).gatewayEvents();

  assert.ok(events.includes(EventType.MessageCreate));
  assert.ok(events.includes(EventType.GuildCreate));
  assert.ok(events.includes(EventType.GuildMemberUpdate));
});

test('guild, channel, role and member are cached by default; others are opt-in', () => {
  const b = bot();

  assert.ok(
    b.guilds.store && b.channels.store && b.roles.store && b.members.store,
  );
  assert.equal(b.users.store, undefined);
  assert.equal(b.messages.store, undefined);
  assert.equal(b.auditLogs.store, undefined);

  const custom = bot({
    cache: { resources: { user: true, auditLog: { ttl: '30s' }, role: false } },
  });

  assert.ok(custom.users.store && custom.auditLogs.store);
  assert.equal(custom.roles.store, undefined);
});

test('an events filter only adds the events of cached resources', () => {
  const events = (b: ReturnType<typeof bot>) =>
    (b as unknown as { gatewayEvents(): EventType[] }).gatewayEvents();
  const plain = events(bot({ events: [EventType.Ready] }));
  const withAudit = events(
    bot({
      events: [EventType.Ready],
      cache: { resources: { auditLog: true } },
    }),
  );

  assert.ok(!plain.includes(EventType.GuildAuditLogEntryCreate));
  assert.ok(!plain.includes(EventType.MessageDelete));
  assert.ok(withAudit.includes(EventType.GuildAuditLogEntryCreate));
});

test('bans, audit log entries and voice states follow their events', async () => {
  const b = bot({
    cache: { resources: { ban: true, auditLog: true, voiceState: true } },
  });
  const only = { cacheOnly: true };

  await push(
    b,
    {
      t: 'GUILD_BAN_ADD',
      s: 0,
      d: { guild_id: 'g1', user: { id: '7', username: 'x' } },
    },
    {
      t: 'GUILD_AUDIT_LOG_ENTRY_CREATE',
      s: 0,
      d: {
        id: '1300000000000000000',
        guild_id: 'g1',
        action_type: 22,
        user_id: '1',
      },
    },
    {
      t: 'VOICE_STATE_UPDATE',
      s: 0,
      d: { guild_id: 'g1', user_id: '7', channel_id: 'v1', session_id: 's' },
    },
  );

  assert.equal((await b.bans.get('g1', '7', only))?.user.username, 'x');
  assert.equal(
    (await b.auditLogs.get('g1', '1300000000000000000'))?.userId,
    '1',
  );
  assert.equal((await b.voiceStates.get('g1', '7', only))?.channelId, 'v1');

  await push(
    b,
    {
      t: 'GUILD_BAN_REMOVE',
      s: 0,
      d: { guild_id: 'g1', user: { id: '7', username: 'x' } },
    },
    {
      t: 'VOICE_STATE_UPDATE',
      s: 0,
      d: { guild_id: 'g1', user_id: '7', channel_id: null, session_id: 's' },
    },
  );
  assert.equal(await b.bans.get('g1', '7', only), null);
  assert.equal(await b.voiceStates.get('g1', '7', only), null);
  await b.stop();
});

test('the worker role refuses the in-memory cache', async () => {
  const b = createBot({
    token: 't',
    role: 'worker',
    logger: silent,
    split: { secret: 's' },
  });

  await assert.rejects(
    () => b.start(),
    /needs a shared cache.*guild, channel, role, member/,
  );

  const scoped = createBot({
    token: 't',
    role: 'worker',
    logger: silent,
    split: { secret: 's' },
    cache: { store: (r, l) => scopeStore(memory()(r, l), r) },
  });

  await assert.rejects(() => scoped.start(), /needs a shared cache/);
});

test('handlers get the shard id and count; guilds.count() asks Discord', async () => {
  const b = bot();
  let seen: unknown;

  b.on('guildMemberUpdate', (_member, meta) => void (seen = meta));
  await push(b, {
    t: 'GUILD_MEMBER_UPDATE',
    s: 5,
    n: 16,
    d: { guild_id: 'g1', user: { id: '1', username: 'a' }, roles: [] },
  });
  assert.deepEqual(seen, { shardId: 5, shardCount: 16 });
  assert.equal(await b.guilds.count(), 1234);
  await b.stop();
});

test('guildUpdate keeps join date and member count; role lists and outage stubs are not cached', async () => {
  const b = bot({ cache: { store: sharedMemory } });
  const { dispatcher } = b as unknown as { dispatcher: Dispatcher };
  const push = async (t: string, d: unknown) => {
    dispatcher.push({ t, s: 0, d });
    await dispatcher.idle();
  };
  const cached = () => b.guilds.get('g7', { cacheOnly: true });

  await push('GUILD_CREATE', {
    id: 'g7',
    name: 'Before',
    joined_at: '2026-01-01T00:00:00Z',
    member_count: 12,
    roles: [{ id: 'r1', name: 'mod' }],
  });
  await push('GUILD_UPDATE', {
    id: 'g7',
    name: 'After',
    roles: [{ id: 'r1', name: 'mod' }],
    emojis: [],
    stickers: [],
  });

  assert.deepEqual(await cached(), {
    id: 'g7',
    name: 'After',
    joinedAt: '2026-01-01T00:00:00Z',
    memberCount: 12,
  });

  await push('GUILD_CREATE', { id: 'g7', unavailable: true });
  assert.equal((await cached())?.name, 'After');
  assert.equal((await b.roles.list('g7', { cacheOnly: true }))?.length, 1);
});
