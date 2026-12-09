import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { Logger } from '@nescord/rest';
import type { GatewayPacket } from '@nescord/ws';
import { createBot, type Bot, type BotOptions } from '../bot';
import { Checks } from '../checks';
import { memory, type StoreFactory } from '../cache/resource-cache';
import { scopeStore } from '../cache/scoped-store';
import type { CacheStore } from '../cache/store';
import { MemoryStore } from '../cache/memory-store';
import {
  InteractionEndpoint as InteractionEndpointClass,
  type InteractionEndpoint,
} from '../interactions';
import { Cooldowns } from './cooldowns';
import { PermissionFlagsBits } from 'discord-api-types/v10';
import { command, group, option, subcommand } from './define';
import { loadCommands } from './loader';
import { CommandRegistry } from './registry';
import { parseSyncMode } from './sync';
import { tokenize } from './text-parser';

const silent: Logger = { info() {}, warn() {}, error() {} };
const GUILD = '100000000000000001';
const CHANNEL = '100000000000000002';
const USER = '100000000000000003';
const OTHER = '100000000000000004';
const BOT_ID = '100000000000000005';
const MOD_ROLE = '100000000000000006';
const ADMIN_ROLE = '100000000000000007';
const GUILD_OWNER = '1';
// Same position as MOD_ROLE but older (lower id), so it ranks above it.
const TIE_ROLE = '100000000000000000';
const TIE_MEMBER = '100000000000000008';
const BOOSTER_ROLE = '100000000000000009';

interface Call {
  method: string;
  path: string;
  body?: any;
}

let server: Server;
let url: string;
let calls: Call[] = [];
let registered: Record<string, unknown[]> = {};

function routes(method: string, path: string, body: any): [number, unknown] {
  let m: RegExpMatchArray | null;

  if (path === '/applications/@me') {
    return [200, { id: 'app' }];
  }

  if ((m = path.match(/^\/applications\/app(?:\/guilds\/(\d+))?\/commands$/))) {
    const key = m[1] ?? 'global';

    if (method === 'PUT') {
      registered[key] = body;
    }

    return [200, registered[key] ?? []];
  }

  if (path === '/users/@me') {
    return [200, { id: BOT_ID, username: 'bot', bot: true }];
  }

  if ((m = path.match(/^\/users\/(\d+)$/))) {
    return [200, { id: m[1], username: `user${m[1].slice(-1)}` }];
  }

  if (path === `/guilds/${GUILD}`) {
    return [200, { id: GUILD, name: 'g', owner_id: GUILD_OWNER }];
  }

  if (path === `/guilds/${GUILD}/roles`) {
    return [
      200,
      [
        { id: GUILD, name: '@everyone', permissions: '0', position: 0 },
        { id: MOD_ROLE, name: 'mod', permissions: String(1 << 4), position: 5 },
        { id: ADMIN_ROLE, name: 'admin', permissions: '0', position: 9 },
        { id: TIE_ROLE, name: 'tie', permissions: '0', position: 5 },
        {
          id: BOOSTER_ROLE,
          name: 'booster',
          permissions: '0',
          position: 1,
          managed: true,
        },
      ],
    ];
  }

  if (path === `/guilds/${GUILD}/members/search`) {
    return [
      200,
      [{ user: { id: OTHER, username: 'other' }, roles: [ADMIN_ROLE] }],
    ];
  }

  if ((m = path.match(/^\/guilds\/\d+\/members\/(\d+)$/))) {
    return [
      200,
      {
        user: { id: m[1], username: 'm' },
        roles:
          m[1] === BOT_ID
            ? [MOD_ROLE]
            : m[1] === OTHER
              ? [ADMIN_ROLE]
              : m[1] === TIE_MEMBER
                ? [TIE_ROLE]
                : [],
      },
    ];
  }

  if (path === `/channels/${CHANNEL}`) {
    return [200, { id: CHANNEL, guild_id: GUILD, name: 'general', type: 0 }];
  }

  if (method === 'POST' && path === `/channels/${CHANNEL}/messages`) {
    return [200, { id: 'm1', channel_id: CHANNEL, content: body.content }];
  }

  if (method === 'POST' && path.startsWith('/interactions/')) {
    return [204, undefined];
  }

  if (path.startsWith('/webhooks/app/')) {
    return method === 'DELETE'
      ? [204, undefined]
      : [200, { id: 'w1', channel_id: CHANNEL, content: body?.content }];
  }

  if ((m = path.match(/^\/channels\/\d+\/messages\/(\w+)$/))) {
    return method === 'DELETE'
      ? [204, undefined]
      : [200, { id: m[1], channel_id: CHANNEL, content: body?.content }];
  }

  if (method === 'POST' && path === `/channels/${CHANNEL}/typing`) {
    return [204, undefined];
  }

  return [404, { message: 'Unknown route', code: 0 }];
}

before(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];

    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const path = new URL(req.url!, 'http://x').pathname.replace(
        /^\/api\/v10/,
        '',
      );
      const raw = Buffer.concat(chunks).toString();
      const body = raw ? JSON.parse(raw) : undefined;

      calls.push({ method: req.method!, path, body });
      const [status, payload] = routes(req.method!, path, body);

      res.writeHead(
        status,
        payload === undefined ? {} : { 'content-type': 'application/json' },
      );
      res.end(payload === undefined ? undefined : JSON.stringify(payload));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => new Promise<void>((r) => server.close(() => r())));

beforeEach(() => {
  calls = [];
  registered = {};
  delete process.env.NESCORD_COMMANDS_SYNC;
});

const ban = command({
  name: 'ban',
  description: 'Ban a member',
  aliases: ['b'],
  permissions: { user: ['BanMembers'] },
  options: {
    user: option.user('Who', { required: true }),
    days: option.integer('Days', { min: 0, max: 7 }),
    reason: option.string('Why'),
  },
  async run(ctx) {
    await ctx.reply(
      `ban ${ctx.options.user.id} ${ctx.options.days ?? 0} ${ctx.options.reason ?? '-'}`,
    );
  },
});
const create = subcommand({
  description: 'Open a ticket',
  options: {
    topic: option.string('Topic', { required: true }),
    priority: option.string('Priority', {
      choices: { Low: 'low', High: 'high' },
    }),
  },
  run: (ctx) =>
    ctx.reply(`open ${ctx.options.topic} (${ctx.options.priority ?? 'low'})`),
});
const ticket = command({
  name: 'ticket',
  description: 'Tickets',
  subcommands: {
    create,
    close: subcommand({
      description: 'Close it',
      permissions: { user: ['ManageChannels'] },
      run: (ctx) => ctx.reply('closed'),
    }),
    add: subcommand({
      description: 'Add someone',
      text: false,
      options: { member: option.member('Who', { required: true }) },
      run: (ctx) => ctx.reply(`added ${ctx.options.member.user.id}`),
    }),
    admin: group({
      description: 'Admin',
      subcommands: {
        purge: subcommand({
          description: 'Purge',
          permissions: { bot: ['ManageChannels'] },
          run: (ctx) => ctx.reply('purged'),
        }),
      },
    }),
  },
});
const boom = command({
  name: 'boom',
  description: 'Throws',
  slash: false,
  run() {
    throw new Error('kaboom');
  },
});
// Worker bots need a store that is not process-local; this one behaves like
// memory but says it is shared, for tests that never run two workers.
const sharedMemory: StoreFactory = (resource, limits) =>
  Object.assign(scopeStore(memory()(resource, limits), resource), {
    local: false,
  });

async function startBot(options: Partial<BotOptions> = {}) {
  const bot = createBot({
    token: 't',
    role: 'worker',
    logger: silent,
    cache: { store: sharedMemory },
    commands: { list: [ban, ticket, boom], text: { prefix: '!' } },
    ...options,
    split: { restUrl: url, workerPort: 0, secret: 's3cret', ...options.split },
  });

  await bot.start();

  return bot;
}

function push(bot: Bot, t: string, d: unknown) {
  (bot as any).dispatcher.push({ t, s: 0, d } satisfies GatewayPacket);
}

async function settle(bot: Bot) {
  await (bot as any).dispatcher.idle();

  for (let i = 0; i < 50 && calls.length === 0; i++) {
    await new Promise((r) => setTimeout(r, 5));
  }

  await new Promise((r) => setTimeout(r, 30));
}

function interaction(data: object, permissions = '0', appPermissions = '0') {
  return {
    id: 'i1',
    token: 'tok',
    application_id: 'app',
    type: 2,
    guild_id: GUILD,
    channel_id: CHANNEL,
    app_permissions: appPermissions,
    member: { user: { id: USER, username: 'u' }, roles: [], permissions },
    data: { type: 1, ...data },
  };
}

const responses = () =>
  calls.filter((c) => c.path.startsWith('/interactions/')).map((c) => c.body);
const sent = () =>
  calls
    .filter((c) => c.method === 'POST' && c.path.endsWith('/messages'))
    .map((c) => c.body.content);

test('option types are inferred from the definition', () => {
  command({
    name: 'types',
    description: 'Type checks',
    options: {
      a: option.string('a', { required: true }),
      b: option.string('b', { choices: { X: 'x', Y: 'y' } }),
      c: option.member('c', { required: true }),
    },
    run(ctx) {
      const a: string = ctx.options.a;
      const b: 'x' | 'y' | undefined = ctx.options.b;
      const c: string = ctx.options.c.user.id;

      // @ts-expect-error unknown option
      void ctx.options.missing;

      return [a, b, c];
    },
  });
});

test('definitions are validated', () => {
  const leaf = (config: object) =>
    command({ description: 'd', run() {}, ...config } as any);

  assert.throws(
    () => new CommandRegistry([leaf({ name: 'Bad' })]),
    /lowercase/,
  );
  assert.throws(
    () => new CommandRegistry([leaf({ name: 'a' }), leaf({ name: 'a' })]),
    /Two commands/,
  );
  assert.throws(
    () =>
      new CommandRegistry([
        leaf({ name: 'a', aliases: ['x'] }),
        leaf({ name: 'b', aliases: ['x'] }),
      ]),
    /Text name "x"/,
  );
  assert.throws(
    () =>
      new CommandRegistry([
        leaf({
          name: 'a',
          options: {
            x: option.string('x'),
            y: option.string('y', { required: true }),
          },
        }),
      ]),
    /must come before/,
  );
  assert.throws(
    () =>
      new CommandRegistry([command({ name: 'a', description: 'd' } as any)]),
    /needs run\(\) or subcommands/,
  );
});

test('slash JSON: subcommands, groups, permissions and slash: false', () => {
  const json = new CommandRegistry([
    ban,
    ticket,
    boom,
  ]).slashCommands() as any[];

  assert.deepEqual(
    json.map((c) => c.name),
    ['ban', 'ticket'],
  );
  assert.equal(json[0].default_member_permissions, String(1n << 2n));
  assert.deepEqual(json[0].contexts, [0]);
  assert.deepEqual(
    json[0].options.map((o: any) => [o.name, o.type, o.required]),
    [
      ['user', 6, true],
      ['days', 4, false],
      ['reason', 3, false],
    ],
  );
  assert.deepEqual(
    json[1].options.map((o: any) => [o.name, o.type]),
    [
      ['create', 1],
      ['close', 1],
      ['add', 1],
      ['admin', 2],
    ],
  );
  assert.deepEqual(json[1].options[0].options[1].choices, [
    { name: 'Low', value: 'low' },
    { name: 'High', value: 'high' },
  ]);
});

test('loads commands from a folder: files, folder/index, skips helpers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nescord-cmd-'));
  const lib = JSON.stringify(resolve(__dirname, '..', 'index.js'));

  await writeFile(
    join(dir, 'ping.js'),
    `const { command } = require(${lib});
module.exports = command({ name: 'ping', description: 'Ping', run: (c) => c.reply('pong') });`,
  );
  await writeFile(
    join(dir, 'esm.mjs'),
    `import core from ${lib};
export default core.command({ name: 'esm', description: 'ESM', run() {} });`,
  );
  await writeFile(
    join(dir, 'compiled.js'),
    `Object.defineProperty(exports, '__esModule', { value: true });
exports.default = require(${lib}).command({ name: 'compiled', description: 'TS output', run() {} });`,
  );
  await writeFile(join(dir, '_helper.js'), 'module.exports = 42;');
  await writeFile(join(dir, 'types.d.ts'), 'export {};');
  await mkdir(join(dir, 'ticket'));
  await writeFile(
    join(dir, 'ticket', 'open.js'),
    `module.exports = require(${lib}).subcommand({ description: 'Open', run() {} });`,
  );
  await writeFile(
    join(dir, 'ticket', 'index.js'),
    `const { command } = require(${lib});
module.exports = command({ name: 'ticket', description: 'T', subcommands: { open: require('./open') } });`,
  );

  const names = (await loadCommands(dir)).map((c) => c.name);

  assert.deepEqual(names, ['compiled', 'esm', 'ping', 'ticket']);
  assert.ok(
    new CommandRegistry(await loadCommands(dir)).leaf(['ticket', 'open']),
  );

  await writeFile(join(dir, 'broken.js'), 'module.exports = { name: "x" };');
  await assert.rejects(loadCommands(dir), /broken\.js must export a command/);
  await assert.rejects(loadCommands('relative/path'), /must be absolute/);
  await rm(dir, { recursive: true });
});

test('slash: routes command, group and subcommand with resolved options', async () => {
  const bot = await startBot();

  push(
    bot,
    'INTERACTION_CREATE',
    interaction(
      {
        name: 'ban',
        options: [
          { name: 'user', type: 6, value: OTHER },
          { name: 'days', type: 4, value: 3 },
        ],
        resolved: { users: { [OTHER]: { id: OTHER, username: 'o' } } },
      },
      String(1n << 2n),
    ),
  );
  await settle(bot);
  assert.equal(responses()[0].type, 4);
  assert.equal(responses()[0].data.content, `ban ${OTHER} 3 -`);
  assert.deepEqual(responses()[0].data.allowed_mentions, { parse: [] });

  calls = [];
  push(
    bot,
    'INTERACTION_CREATE',
    interaction(
      {
        name: 'ticket',
        options: [
          { name: 'admin', type: 2, options: [{ name: 'purge', type: 1 }] },
        ],
      },
      '0',
      String(1 << 4),
    ),
  );
  await settle(bot);
  assert.equal(responses()[0].data.content, 'purged');
  await bot.stop();
});

test('slash: subcommand permissions are checked at run time', async () => {
  const bot = await startBot();

  push(
    bot,
    'INTERACTION_CREATE',
    interaction({ name: 'ticket', options: [{ name: 'close', type: 1 }] }),
  );
  await settle(bot);
  assert.match(responses()[0].data.content, /You need Manage Channels/);
  assert.equal(responses()[0].data.flags, 64);

  calls = [];
  push(
    bot,
    'INTERACTION_CREATE',
    interaction({
      name: 'ticket',
      options: [
        { name: 'admin', type: 2, options: [{ name: 'purge', type: 1 }] },
      ],
    }),
  );
  await settle(bot);
  assert.match(responses()[0].data.content, /I need Manage Channels/);
  await bot.stop();
});

test('slash: an unknown command gets an answer instead of hanging', async () => {
  const bot = await startBot();

  push(bot, 'INTERACTION_CREATE', interaction({ name: 'gone' }));
  await settle(bot);
  assert.match(responses()[0].data.content, /no longer available/);
  await bot.stop();
});

const message = (content: string, extra: object = {}) => ({
  id: 'msg',
  guild_id: GUILD,
  channel_id: CHANNEL,
  content,
  author: { id: USER, username: 'u' },
  member: { roles: [] },
  ...extra,
});

test('text: prefix, alias, mentions, greedy last string and choices', async () => {
  const bot = await startBot();

  push(bot, 'MESSAGE_CREATE', message(`!b <@${OTHER}> 2 spamming links`));
  push(bot, 'MESSAGE_CREATE', message('!ticket create "billing help" HIGH'));
  push(bot, 'MESSAGE_CREATE', message('hello there'));
  push(
    bot,
    'MESSAGE_CREATE',
    message('!ping', { author: { id: OTHER, bot: true } }),
  );
  await settle(bot);

  assert.ok(sent().includes('open billing help (high)'));
  // The user lacks Ban Members (owner is someone else, @everyone has 0).
  assert.ok(sent().some((s) => /You need Ban Members/.test(s)));
  assert.equal(sent().length, 2);
  await bot.stop();
});

test('text: usage on bad input, slash-only subcommands, subcommand list', async () => {
  const bot = await startBot();

  push(bot, 'MESSAGE_CREATE', message('!ticket create'));
  await settle(bot);
  assert.match(
    sent()[0],
    /Missing `topic`[\s\S]*Usage: `ticket create <topic> \[priority\]`/,
  );

  calls = [];
  push(bot, 'MESSAGE_CREATE', message('!ticket add someone'));
  await settle(bot);
  assert.match(sent()[0], /Use `\/ticket add` instead/);

  calls = [];
  push(bot, 'MESSAGE_CREATE', message('!ticket'));
  await settle(bot);
  assert.match(sent()[0], /ticket create <topic>/);
  assert.doesNotMatch(sent()[0], /ticket add/);
  await bot.stop();
});

test('a failing command is logged and answered; onError overrides', async () => {
  let bot = await startBot();

  push(bot, 'MESSAGE_CREATE', message('!boom'));
  await settle(bot);
  assert.deepEqual(sent(), ['Something went wrong.']);
  await bot.stop();

  const errors: string[] = [];

  calls = [];
  bot = await startBot({
    commands: {
      list: [boom],
      text: { prefix: ['?'] },
      onError: (err, ctx) =>
        errors.push(`${ctx.name}: ${(err as Error).message}`),
    },
  });
  push(bot, 'MESSAGE_CREATE', message('?boom'));
  await settle(bot);
  assert.deepEqual(errors, ['boom: kaboom']);
  await bot.stop();
});

test('onError runs per subcommand, group and command, and false falls through', async () => {
  const seen: string[] = [];
  const fail = () => {
    throw new Error('kaboom');
  };
  const tools = command({
    name: 'tools',
    description: 'Tools',
    slash: false,
    onError: (_err, ctx) => {
      seen.push('command');

      return ctx.reply('command handled');
    },
    subcommands: {
      own: subcommand({
        description: 'Own handler',
        onError: (_err, ctx) => ctx.reply('own handled'),
        run: fail,
      }),
      pass: subcommand({
        description: 'Passes on',
        onError: () => {
          seen.push('sub');

          return false;
        },
        run: fail,
      }),
    },
  });
  const bot = await startBot({
    commands: { list: [tools], text: { prefix: '!' } },
  });

  push(bot, 'MESSAGE_CREATE', message('!tools own'));
  await settle(bot);
  assert.deepEqual(sent(), ['own handled']);

  calls = [];
  push(bot, 'MESSAGE_CREATE', message('!tools pass'));
  await settle(bot);
  assert.deepEqual(sent(), ['command handled']);
  assert.deepEqual(seen, ['sub', 'command']);
  await bot.stop();
});

test('Checks compare role positions and permissions through the cache', async () => {
  const bot = await startBot();
  const top = (id: string) => Checks.highestRole(bot, GUILD, id);

  assert.equal(await top(BOT_ID), 5);
  assert.equal(await top(USER), 0);
  assert.equal(await top(OTHER), 9);
  assert.equal(await top(GUILD_OWNER), Number.POSITIVE_INFINITY);
  assert.equal(await Checks.isGuildOwner(bot, GUILD, GUILD_OWNER), true);

  assert.equal(await Checks.botOutranks(bot, GUILD, USER), true);
  assert.equal(await Checks.botOutranks(bot, GUILD, OTHER), false);
  assert.equal(await Checks.botOutranks(bot, GUILD, GUILD_OWNER), false);
  assert.equal(await Checks.outranks(bot, GUILD, OTHER, BOT_ID), true);
  assert.equal(await Checks.outranks(bot, GUILD, USER, BOT_ID), false);
  assert.equal(await Checks.outranks(bot, GUILD, BOT_ID, BOT_ID), false);

  assert.equal(
    await Checks.hasPermission(bot, GUILD, BOT_ID, ['ManageChannels']),
    true,
  );
  assert.equal(
    await Checks.hasPermission(
      bot,
      GUILD,
      BOT_ID,
      [PermissionFlagsBits.ManageChannels],
      CHANNEL,
    ),
    true,
  );
  assert.equal(
    await Checks.hasPermission(bot, GUILD, BOT_ID, ['BanMembers']),
    false,
  );

  calls = [];
  await top(BOT_ID);
  assert.equal(calls.length, 0, 'second lookups are served from the cache');
  await bot.stop();
});

test('commands read the configured store first and call Discord only on a miss', async () => {
  const gets: string[] = [];
  const sets: string[] = [];
  const spy: CacheStore = {
    name: 'spy',
    close: async () => undefined,
    ...(() => {
      const inner = memory()('user', { ttl: 0, max: 100 });

      return {
        get: async (key: string) => {
          gets.push(key);

          return inner.get(key);
        },
        set: async (key: string, value: unknown, options?: any) => {
          sets.push(key);

          return inner.set(key, value, options);
        },
        delete: (key: string) => inner.delete(key),
        clear: () => inner.clear(),
      };
    })(),
  } as unknown as CacheStore;
  const whois = command({
    name: 'whois',
    description: 'Who is it',
    options: { user: option.user('Who', { required: true }) },
    run: (ctx) => ctx.reply(ctx.options.user.id),
  });
  const bot = await startBot({
    commands: { list: [whois], text: { prefix: '!' } },
    cache: { store: sharedMemory, resources: { user: { store: () => spy } } },
  });
  const userFetches = () =>
    calls.filter((c) => c.path === `/users/${OTHER}`).length;

  push(bot, 'MESSAGE_CREATE', message(`!whois <@${OTHER}>`));
  await settle(bot);
  assert.equal(userFetches(), 1, 'a cache miss falls back to Discord');
  assert.ok(gets.includes(OTHER) && sets.includes(OTHER));

  calls = [];
  push(bot, 'MESSAGE_CREATE', message(`!whois <@${OTHER}>`));
  await settle(bot);
  assert.equal(userFetches(), 0, 'the second run is a store hit');
  await bot.stop();
});

test('sync writes only when commands differ', async () => {
  const bot = createBot({
    token: 't',
    logger: silent,
    commands: { list: [ban, ticket] },
    split: { restUrl: url, secret: 's3cret' },
  });
  const first = await bot.syncCommands(`guild:${GUILD}`);

  assert.equal(first[0].changed, true);
  assert.deepEqual(first[0].added, ['ban', 'ticket']);
  assert.equal(calls.filter((c) => c.method === 'PUT').length, 1);

  calls = [];
  const second = await bot.syncCommands(`guild:${GUILD}`);

  assert.equal(second[0].changed, false);
  assert.equal(calls.filter((c) => c.method === 'PUT').length, 0);
  assert.deepEqual(await bot.syncCommands('off'), []);
});

test('only the process running shard 0 syncs; env overrides options', async () => {
  process.env.NESCORD_COMMANDS_SYNC = 'global';

  const gateway = (shardIds?: number[]) =>
    createBot({
      token: 't',
      role: 'gateway',
      logger: silent,
      gateway: { shardIds },
      commands: { list: [ban], sync: 'off' },
      split: { restUrl: url, secret: 's3cret' },
    });
  const puts = () => calls.filter((c) => c.method === 'PUT').length;

  // The gateway stops right after the command step because no workerUrl is set.
  await assert.rejects(gateway([1, 2]).start(), /workerUrl/);
  assert.equal(puts(), 0);

  await assert.rejects(gateway([0, 1]).start(), /workerUrl/);
  assert.equal(puts(), 1);

  await assert.rejects(gateway().start(), /workerUrl/);
  assert.equal(puts(), 1, 'second run sees no change');

  const worker = await startBot({ commands: { list: [ban] } });

  assert.equal(puts(), 1, 'workers never sync');
  await worker.stop();
});

test('sync mode parsing', () => {
  assert.deepEqual(parseSyncMode(undefined), { scope: 'off' });
  assert.deepEqual(parseSyncMode(`guild:${GUILD}, ${CHANNEL}`), {
    scope: 'guild',
    guildIds: [GUILD, CHANNEL],
  });
  assert.throws(() => parseSyncMode('guild:abc'), /Invalid command sync mode/);
  assert.throws(() => parseSyncMode('yes'), /Invalid/);
});

test('tokenize keeps quoted text together', () => {
  assert.deepEqual(
    tokenize(`a "b c" 'd e' f`).map((t) => t.value),
    ['a', 'b c', 'd e', 'f'],
  );
});

test('command contexts know their shard', async () => {
  let shard: unknown;
  const where = command({
    name: 'where',
    description: 'Which shard',
    run(ctx) {
      shard = [ctx.shardId, ctx.shardCount];
    },
  });
  const bot = await startBot({
    commands: { list: [where], text: { prefix: '!' } },
  });
  const { dispatcher } = bot as unknown as {
    dispatcher: { push(p: object): void; idle(): Promise<void> };
  };

  dispatcher.push({ t: 'MESSAGE_CREATE', s: 2, n: 4, d: message('!where') });
  await dispatcher.idle();
  assert.deepEqual(shard, [2, 4]);
  await bot.stop();
});

const posts = () =>
  calls.filter((c) => c.method === 'POST' && c.path.endsWith('/messages'));

test('Checks: yes/no checks, combined ones, and ties go to the older role', async () => {
  const bot = await startBot();
  const mod = (actor: string, target: string) =>
    Checks.canModerate(bot, GUILD, actor, target);
  const role = (actor: string, roleId: string) =>
    Checks.canManageRole(bot, GUILD, actor, roleId);

  // OTHER: admin (9). BOT_ID: mod (5). USER: no roles. GUILD_OWNER owns it.
  assert.equal(await mod(OTHER, USER), true);
  assert.equal(await mod(USER, USER), false, 'not yourself');
  assert.equal(await mod(OTHER, GUILD_OWNER), false, 'not the owner');
  assert.equal(await mod(OTHER, BOT_ID), false, 'not the bot');
  assert.equal(await mod(USER, OTHER), false, 'user below target');
  assert.equal(await mod(GUILD_OWNER, OTHER), false, 'bot below target');
  assert.equal(await mod(GUILD_OWNER, USER), true);

  assert.equal(await Checks.outranks(bot, GUILD, GUILD_OWNER, OTHER), true);
  assert.equal(await Checks.botOutranks(bot, GUILD, OTHER), false);
  assert.equal(await Checks.outranks(bot, GUILD, TIE_MEMBER, BOT_ID), true);
  assert.equal(await Checks.outranks(bot, GUILD, BOT_ID, TIE_MEMBER), false);

  assert.equal(await Checks.outranksRole(bot, GUILD, OTHER, MOD_ROLE), true);
  assert.equal(await Checks.outranksRole(bot, GUILD, USER, MOD_ROLE), false);
  assert.equal(
    await Checks.outranksRole(bot, GUILD, GUILD_OWNER, ADMIN_ROLE),
    true,
  );
  assert.equal(
    await Checks.botOutranksRole(bot, GUILD, MOD_ROLE),
    false,
    'its own top role',
  );
  assert.equal(await Checks.botOutranksRole(bot, GUILD, BOOSTER_ROLE), true);
  assert.equal(
    await Checks.outranksRole(bot, GUILD, OTHER, '999999999999999999'),
    false,
  );

  assert.equal(await role(OTHER, GUILD), false, '@everyone');
  assert.equal(await role(OTHER, '999999999999999999'), false, 'unknown');
  assert.equal(await role(OTHER, BOOSTER_ROLE), false, 'managed');
  assert.equal(await role(USER, ADMIN_ROLE), false, 'user below');
  assert.equal(await role(OTHER, MOD_ROLE), false, 'bot below');
  assert.equal(
    await role(OTHER, TIE_ROLE),
    false,
    'tie: older role is above the bot',
  );
  assert.equal(
    await Checks.hasPermission(bot, GUILD, BOT_ID, 'ManageChannels'),
    true,
  );
  await bot.stop();
});

test('ctx checks answer yes or no, for slash from the interaction and for text computed', async () => {
  const seen: unknown[] = [];
  const perms = command({
    name: 'perms',
    description: 'Permission helpers',
    contexts: ['guild', 'dm'],
    async run(ctx) {
      seen.push([
        ctx.source,
        await ctx.hasPermission('BanMembers'),
        await ctx.botHasPermission(['ManageChannels']),
        await ctx.canModerate(OTHER),
        await ctx.canManageRole({ id: GUILD }),
        await ctx.isGuildOwner(),
        await ctx.isGuildOwner(GUILD_OWNER),
        await ctx.outranks({ id: OTHER }),
        await ctx.botOutranks(USER),
        await ctx.outranksRole(GUILD),
        await ctx.botOutranksRole(BOOSTER_ROLE),
      ]);
    },
  });
  const bot = await startBot({
    commands: { list: [perms], text: { prefix: '!' } },
  });

  push(
    bot,
    'INTERACTION_CREATE',
    interaction({ name: 'perms' }, String(1n << 2n), String(1 << 4)),
  );
  await settle(bot);
  push(bot, 'MESSAGE_CREATE', message('!perms'));
  await settle(bot);
  push(bot, 'MESSAGE_CREATE', message('!perms', { guild_id: undefined }));
  await settle(bot);
  assert.deepEqual(seen, [
    ['slash', true, true, false, false, false, true, false, true, false, true],
    ['text', false, true, false, false, false, true, false, true, false, true],
    // DMs: no server, so every server check is false.
    [
      'text',
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ],
  ]);
  await bot.stop();
});

test('text: prefix function gets the message, empty prefix, longest wins, ctx.prefix and onUnknown', async () => {
  const prefixes: string[] = [];
  const unknown: unknown[] = [];
  const echo = command({
    name: 'echo',
    description: 'Echo',
    options: { text: option.string('Text') },
    run: (ctx) => `${ctx.prefix}|${ctx.options.text ?? ''}`,
  });
  const bot = await startBot({
    commands: {
      list: [echo],
      text: {
        prefix: (msg) => {
          prefixes.push(msg.channelId);

          // Members with no roles may skip the prefix.
          return msg.member?.roles.length ? ['?'] : ['?', '??', ''];
        },
        onUnknown: (msg, info) => unknown.push(info),
      },
    },
  });

  push(bot, 'MESSAGE_CREATE', message('??echo hi'));
  await settle(bot);
  push(bot, 'MESSAGE_CREATE', message('echo there'));
  await settle(bot);
  push(bot, 'MESSAGE_CREATE', message('?tag rules now'));
  await settle(bot);
  push(
    bot,
    'MESSAGE_CREATE',
    message('echo nope', { member: { roles: [MOD_ROLE] } }),
  );
  await settle(bot);

  assert.deepEqual(sent(), ['??|hi', '|there']);
  assert.equal(prefixes[0], CHANNEL);
  assert.deepEqual(unknown, [{ prefix: '?', name: 'tag', args: 'rules now' }]);
  await bot.stop();
});

test('before hooks run outermost first, before permissions, and false stops', async () => {
  const order: string[] = [];
  const guarded = command({
    name: 'guarded',
    description: 'Guarded',
    permissions: { user: ['BanMembers'] },
    before: () => {
      order.push('command');
    },
    subcommands: {
      go: subcommand({
        description: 'Go',
        before: () => {
          order.push('sub');

          return false;
        },
        run: () => 'ran',
      }),
    },
  });
  const bot = await startBot({
    commands: {
      list: [guarded],
      text: { prefix: '!' },
      before: (ctx) => {
        order.push('global');

        return ctx.channelId !== 'ignored';
      },
    },
  });

  push(bot, 'MESSAGE_CREATE', message('!guarded go'));
  await settle(bot);
  assert.deepEqual(order, ['global', 'command', 'sub']);
  // Stopped before the permission check, so no "You need Ban Members".
  assert.deepEqual(sent(), []);

  order.length = 0;
  push(bot, 'MESSAGE_CREATE', message('!guarded', { channel_id: 'ignored' }));
  await settle(bot);
  assert.deepEqual(order, ['global']);
  assert.deepEqual(sent(), []);
  await bot.stop();
});

test('enabled: false removes commands and subcommands from slash and text', async () => {
  const unknown: string[] = [];
  const off = command({
    name: 'off',
    description: 'Off',
    enabled: false,
    run: () => 'should not run',
  });
  const partly = command({
    name: 'partly',
    description: 'Partly on',
    subcommands: {
      on: subcommand({ description: 'On', run: () => 'on' }),
      gone: subcommand({ description: 'Gone', enabled: false, run: () => 'x' }),
    },
  });
  const registry = new CommandRegistry([off, partly]);

  assert.deepEqual(
    registry
      .slashCommands()
      .map((c: any) => [c.name, c.options.map((o: any) => o.name)]),
    [['partly', ['on']]],
  );

  const bot = await startBot({
    commands: {
      list: [off, partly],
      text: { prefix: '!', onUnknown: (_m, info) => unknown.push(info.name) },
    },
  });

  push(bot, 'MESSAGE_CREATE', message('!off'));
  push(bot, 'MESSAGE_CREATE', message('!partly gone'));
  await settle(bot);
  assert.deepEqual(unknown, ['off']);
  assert.deepEqual(sent(), ['Usage:\n`partly on`']);

  calls = [];
  push(bot, 'INTERACTION_CREATE', interaction({ name: 'off' }));
  await settle(bot);
  assert.match(responses()[0].data.content, /no longer available/);
  await bot.stop();
});

test('messages: every built-in answer can be replaced or silenced', async () => {
  const seen: unknown[] = [];
  const bot = await startBot({
    commands: {
      list: [ban, ticket],
      text: { prefix: '!' },
      messages: {
        unknownSubcommand: (ctx, info) =>
          `No ${ctx.name} ${info.given ?? ''}. Try: ${info.usages.join(' | ')}`,
        missingPermissions: (_ctx, info) => {
          seen.push(info);

          return null;
        },
        invalidOption: (_ctx, { error }) => `bad: ${error}`,
        slashOnly: () => 'slash please',
      },
    },
  });

  push(bot, 'MESSAGE_CREATE', message('!ticket purge'));
  await settle(bot);
  assert.match(sent()[0], /^No ticket purge\. Try: ticket create <topic>/);

  calls = [];
  push(bot, 'MESSAGE_CREATE', message(`!ban <@${OTHER}>`));
  push(bot, 'MESSAGE_CREATE', message('!ticket create'));
  push(bot, 'MESSAGE_CREATE', message('!ticket add x'));
  await settle(bot);
  assert.deepEqual(seen, [{ who: 'user', missing: ['BanMembers'] }]);
  assert.deepEqual(sent().sort(), ['bad: Missing `topic`.', 'slash please']);
  await bot.stop();
});

test('cooldowns: uses per window, shared by subcommands, custom message', async () => {
  const slow = command({
    name: 'slow',
    description: 'Slow',
    cooldown: { seconds: 60, uses: 2 },
    subcommands: {
      a: subcommand({ description: 'A', run: () => 'a' }),
      b: subcommand({ description: 'B', run: () => 'b' }),
      own: subcommand({
        description: 'Own window',
        cooldown: { seconds: 60, per: 'guild' },
        run: () => 'own',
      }),
    },
  });
  const bot = await startBot({
    commands: {
      list: [slow],
      text: { prefix: '!' },
      messages: { cooldown: (_c, { retryAfter }) => `wait ${retryAfter > 0}` },
    },
  });

  for (const content of [
    '!slow a',
    '!slow b',
    '!slow a',
    '!slow own',
    '!slow own',
  ]) {
    push(bot, 'MESSAGE_CREATE', message(content));
    await settle(bot);
  }

  assert.deepEqual(sent(), ['a', 'b', 'wait true', 'own', 'wait true']);
  await bot.stop();
});

test('cooldowns: several windows must all allow a use, and a refused use counts nowhere', async () => {
  const busy = command({
    name: 'busy',
    description: 'Busy',
    // One use per user, two per server.
    cooldown: [
      { seconds: 60, per: 'user' },
      { seconds: 60, uses: 2, per: 'guild' },
    ],
    run: (ctx) => `ok ${ctx.user.id.slice(-1)}`,
  });
  const bot = await startBot({
    commands: {
      list: [busy],
      text: { prefix: '!' },
      messages: { cooldown: (ctx) => `wait ${ctx.user.id.slice(-1)}` },
    },
  });
  const by = (id: string) =>
    message('!busy', { author: { id, username: 'x' } });

  for (const id of [USER, USER, OTHER, TIE_MEMBER]) {
    push(bot, 'MESSAGE_CREATE', by(id));
    await settle(bot);
  }

  // USER's second try was refused by the user window and gave the server
  // window its use back, so OTHER still fits; the server is full after that.
  assert.deepEqual(sent(), ['ok 3', 'wait 3', 'ok 4', 'wait 8']);
  await bot.stop();
});

test('cooldowns: scopes combine into one key; DMs stand in for the server', async () => {
  const registry = new CommandRegistry([
    command({
      name: 'c',
      description: 'C',
      cooldown: [
        3,
        { seconds: 1, per: ['user', 'channel'] },
        { seconds: 1, per: 'global' },
      ],
      run: () => undefined,
    }),
  ]);
  const [leaf] = registry.allLeaves();

  assert.deepEqual(
    leaf.cooldowns.map((w) => [w.key, w.seconds, w.uses, w.per]),
    [
      ['c#0', 3, 1, ['guild', 'user']],
      ['c#1', 1, 1, ['channel', 'user']],
      ['c#2', 1, 1, []],
    ],
  );

  const keys: string[] = [];
  const spy = new MemoryStore();
  const increment = spy.increment.bind(spy);

  spy.increment = (key, ttl, by) => {
    keys.push(key);

    return increment(key, ttl, by);
  };

  await new Cooldowns(spy).use(leaf.cooldowns, {
    guildId: '',
    channelId: 'dmchan',
    userId: USER,
  });
  assert.deepEqual(keys, [
    `c#0:gdmdmchan:u${USER}`,
    `c#1:cdmchan:u${USER}`,
    'c#2:*',
  ]);
  await spy.close();

  assert.throws(
    () =>
      new CommandRegistry([
        command({ name: 'x', description: 'X', cooldown: [], run: () => 1 }),
      ]),
    /at least one window/,
  );
  assert.throws(
    () =>
      new CommandRegistry([
        command({
          name: 'x',
          description: 'X',
          cooldown: { seconds: 1, per: ['user', 'everyone' as never] },
          run: () => 1,
        }),
      ]),
    /cooldown per/,
  );
});

test('cooldowns fall back to get + set on stores without increment, writing nothing when refused', async () => {
  const inner = new MemoryStore();
  const plain: CacheStore = {
    name: 'plain',
    get: (k) => inner.get(k),
    set: (k, v, o) => inner.set(k, v, o),
    delete: (k) => inner.delete(k),
    getMany: (k) => inner.getMany(k),
    setMany: (e, o) => inner.setMany(e, o),
    deleteMany: (k) => inner.deleteMany(k),
    clear: (p) => inner.clear(p),
    close: () => inner.close(),
  };
  const cooldowns = new Cooldowns(plain);
  const windows = [
    { key: 'x#0', seconds: 60, uses: 1, per: ['user'] as const },
    { key: 'x#1', seconds: 60, uses: 2, per: [] as const },
  ];
  const who = { guildId: GUILD, channelId: CHANNEL, userId: USER };

  assert.equal(await cooldowns.use(windows, who), 0);
  assert.ok((await cooldowns.use(windows, who)) > 0);
  assert.deepEqual(await inner.get('x#1:*'), {
    count: 1,
    until: (await inner.get<{ until: number }>('x#1:*'))!.until,
  });
  assert.equal(await cooldowns.use(windows, { ...who, userId: OTHER }), 0);
  assert.ok((await cooldowns.use(windows, { ...who, userId: TIE_MEMBER })) > 0);
  await inner.close();
});

test('a worker refuses a process-local store for cooldowns', async () => {
  const slow = command({
    name: 'slow',
    description: 'Slow',
    cooldown: 5,
    run: () => 'x',
  });

  await assert.rejects(
    () =>
      startBot({
        commands: { list: [slow], store: new MemoryStore() },
      }),
    /cooldown need a shared store/,
  );
});

test('replies: returned bodies, send without reference, edit, delete, defer, after', async () => {
  const after: unknown[] = [];
  const replies = command({
    name: 'replies',
    description: 'Reply helpers',
    subcommands: {
      give: subcommand({
        description: 'Return',
        run: () => ({ content: 'returned' }),
      }),
      edit: subcommand({
        description: 'Edit',
        defer: true,
        async run(ctx) {
          await ctx.send('plain');
          await ctx.editReply('edited');
          await ctx.deleteReply();
        },
      }),
      slow: subcommand({
        description: 'Deferred',
        defer: 'ephemeral',
        run: () => 'later',
      }),
      fail: subcommand({
        description: 'Fails',
        run() {
          throw new Error('nope');
        },
      }),
    },
  });
  const bot = await startBot({
    commands: {
      list: [replies],
      text: { prefix: '!' },
      onError: () => undefined,
      after: (ctx, result) =>
        after.push([
          ctx.name,
          (result.error as Error)?.message,
          result.ms >= 0,
        ]),
    },
  });

  push(bot, 'MESSAGE_CREATE', message('!replies give'));
  await settle(bot);
  assert.equal(posts()[0].body.content, 'returned');
  assert.ok(posts()[0].body.message_reference);

  calls = [];
  push(bot, 'MESSAGE_CREATE', message('!replies edit'));
  await settle(bot);
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    [
      `POST /channels/${CHANNEL}/typing`,
      `POST /channels/${CHANNEL}/messages`,
      `PATCH /channels/${CHANNEL}/messages/m1`,
      `DELETE /channels/${CHANNEL}/messages/m1`,
    ],
  );
  assert.equal(posts()[0].body.message_reference, undefined);

  calls = [];
  push(
    bot,
    'INTERACTION_CREATE',
    interaction({ name: 'replies', options: [{ name: 'slow', type: 1 }] }),
  );
  await settle(bot);
  assert.deepEqual(responses()[0], { type: 5, data: { flags: 64 } });
  assert.equal(
    calls.find((c) => c.method === 'PATCH')?.path,
    '/webhooks/app/tok/messages/@original',
  );

  push(bot, 'MESSAGE_CREATE', message('!replies fail'));
  await settle(bot);
  assert.deepEqual(after, [
    ['replies give', undefined, true],
    ['replies edit', undefined, true],
    ['replies slow', undefined, true],
    ['replies fail', 'nope', true],
  ]);
  await bot.stop();
});

test('text: members can be given by name', async () => {
  const who = command({
    name: 'who',
    description: 'Who',
    options: { member: option.member('Member', { required: true }) },
    run: (ctx) => `found ${ctx.options.member.user.id}`,
  });
  const bot = await startBot({
    commands: { list: [who], text: { prefix: '!' } },
  });

  push(bot, 'MESSAGE_CREATE', message('!who Other'));
  push(bot, 'MESSAGE_CREATE', message('!who nobody'));
  await settle(bot);
  assert.deepEqual(sent().sort(), [
    '`member`: no member "nobody"\nUsage: `who <member>`',
    `found ${OTHER}`,
  ]);
  await bot.stop();
});

function signer() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url');

  return {
    publicKey: raw.toString('hex'),
    headers(body: string, key = privateKey, at = Date.now() / 1000) {
      const timestamp = String(Math.floor(at));

      return {
        'x-signature-timestamp': timestamp,
        'x-signature-ed25519': sign(
          null,
          Buffer.from(timestamp + body),
          key,
        ).toString('hex'),
      };
    },
  };
}

test('HTTP interactions: signature, ping, answer in the response, auto-defer', async () => {
  const keys = signer();
  const slow = command({
    name: 'slow',
    description: 'Slow',
    async run(ctx) {
      await new Promise((r) => setTimeout(r, 80));
      await ctx.reply('done');
    },
  });
  const bot = await startBot({
    commands: { list: [ban, slow], text: { prefix: '!' } },
    interactions: { publicKey: keys.publicKey, deferAfter: 30 },
  });
  const endpoint = (bot as any).interactionEndpoint as InteractionEndpoint;
  const post = (payload: object, headers?: object) => {
    const body = JSON.stringify(payload);

    return endpoint.handle((headers ?? keys.headers(body)) as never, body);
  };

  assert.deepEqual(await post({ id: 'p', type: 1 }), [200, { type: 1 }]);
  assert.deepEqual(
    await post({ id: 'p', type: 1 }, keys.headers('other body')),
    [401],
  );
  assert.deepEqual(
    await post({ id: 'p', type: 1 }, signer().headers('{"id":"p","type":1}')),
    [401],
  );

  const [status, answer] = (await post(
    interaction(
      {
        name: 'ban',
        options: [{ name: 'user', type: 6, value: OTHER }],
        resolved: { users: { [OTHER]: { id: OTHER, username: 'o' } } },
      },
      String(1n << 2n),
    ),
  )) as [number, any];

  assert.equal(status, 200);
  assert.equal(answer.type, 4);
  assert.equal(answer.data.content, `ban ${OTHER} 0 -`);
  assert.deepEqual(responses(), [], 'no callback request was made');

  const [, late] = (await post({
    ...interaction({ name: 'slow' }),
    id: 'i2',
  })) as [number, any];

  assert.deepEqual(late, { type: 5, data: { flags: 64 } });
  await settle(bot);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(calls.find((c) => c.method === 'PATCH')?.body.content, 'done');
  await bot.stop();
});

test('HTTP interactions: old or repeated requests are refused; nescord acknowledges privately', async () => {
  const keys = signer();
  const pushed: unknown[] = [];
  const endpoint = new InteractionEndpointClass(
    { publicKey: keys.publicKey, deferAfter: 0 },
    (packet) => void pushed.push(packet.d),
    silent,
  );
  const post = (payload: object, at?: number) => {
    const body = JSON.stringify(payload);

    return endpoint.handle(keys.headers(body, undefined, at) as never, body);
  };
  const onMessage = { message: { id: 'm' } };
  const privately = [200, { type: 5, data: { flags: 64 } }];

  assert.deepEqual(
    await post({ id: 'old', type: 2 }, Date.now() / 1000 - 600),
    [401],
  );
  assert.deepEqual(await post({ id: 'c', type: 2 }), privately);
  assert.deepEqual(await post({ id: 'c', type: 2 }), [400], 'replayed');
  assert.deepEqual(await post({ id: 'f', type: 5 }), privately);
  assert.deepEqual(await post({ id: 'g', type: 5, ...onMessage }), [
    200,
    { type: 6 },
  ]);
  assert.deepEqual(await post({ id: 'b', type: 3, ...onMessage }), [
    200,
    { type: 6 },
  ]);
  assert.deepEqual(await post({ id: 'a', type: 4 }), [
    200,
    { type: 8, data: { choices: [] } },
  ]);
  assert.equal(pushed.length, 5);
});

test('HTTP interactions: an answer after nescord acknowledged a click becomes an edit or a follow-up', async () => {
  const keys = signer();
  const bot = await startBot({
    interactions: { publicKey: keys.publicKey, deferAfter: 0 },
  });
  const endpoint = (bot as any).interactionEndpoint as InteractionEndpoint;
  const clicked = async (id: string) => {
    const body = JSON.stringify({
      ...interaction({}),
      id,
      type: 3,
      message: { id: 'm1', channel_id: CHANNEL },
      data: { custom_id: 'x', component_type: 2 },
    });

    assert.deepEqual(await endpoint.handle(keys.headers(body) as never, body), [
      200,
      { type: 6 },
    ]);

    return { id, token: 'tok', applicationId: 'app' };
  };

  assert.equal(
    await bot.respond(await clicked('c1'), {
      type: 7,
      data: { content: 'updated' },
    }),
    'deferred',
  );
  await bot.respond(await clicked('c2'), {
    type: 4,
    data: { content: 'new' },
  });
  await assert.rejects(
    bot.respond(await clicked('c3'), { type: 9, data: {} }),
    /Too late for a type 9 answer/,
  );

  const webhook = calls
    .filter((c) => c.path.startsWith('/webhooks/app/tok'))
    .map((c) => [c.method, c.path, c.body?.content]);

  assert.deepEqual(webhook, [
    ['PATCH', '/webhooks/app/tok/messages/@original', 'updated'],
    ['POST', '/webhooks/app/tok', 'new'],
  ]);
  assert.deepEqual(responses(), [], 'no callback request was made');
  await bot.stop();
});

test('metadata: leaves and ctx carry path, description, category and frozen meta', async () => {
  let seen: any;
  const info = command({
    name: 'info',
    description: 'Info',
    category: 'Tools',
    aliases: ['i'],
    meta: { premium: false, area: 'tools' },
    subcommands: {
      deep: group({
        description: 'Deep',
        meta: { area: 'deep' },
        subcommands: {
          look: subcommand({
            description: 'Look closely',
            meta: { premium: true },
            run(ctx) {
              seen = {
                name: ctx.name,
                path: ctx.path,
                category: ctx.category,
                meta: ctx.meta,
                aliases: ctx.command.aliases,
                frozen: Object.isFrozen(ctx.meta),
              };
            },
          }),
        },
      }),
    },
  });
  const registry = new CommandRegistry([info]);
  const leaf = registry.leaf(['info', 'deep', 'look'])!;

  assert.equal(leaf.description, 'Look closely');
  assert.equal(leaf.category, 'Tools');
  assert.deepEqual(leaf.meta, { premium: true, area: 'deep' });
  assert.ok(Object.isFrozen(leaf) && Object.isFrozen(leaf.meta));
  assert.throws(() => {
    (leaf.meta as any).premium = false;
  }, TypeError);

  const bot = await startBot({
    commands: { list: [info], text: { prefix: '!' } },
  });

  push(bot, 'MESSAGE_CREATE', message('!i deep look'));
  await settle(bot);
  assert.deepEqual(seen, {
    name: 'info deep look',
    path: ['info', 'deep', 'look'],
    category: 'Tools',
    meta: { premium: true, area: 'deep' },
    aliases: ['i'],
    frozen: true,
  });
  await bot.stop();
});

test('edge cases: a hook that replied stops, mention prefix, sent messages, slash-only groups, deferAfter', async () => {
  const ran: string[] = [];
  const guarded = command({
    name: 'guarded',
    description: 'Guarded',
    before: (ctx) => ctx.user.id === OTHER || ctx.reply('owner only'),
    run: () => {
      ran.push('guarded');
    },
  });
  const where = command({
    name: 'where',
    description: 'Prefix',
    run: (ctx) => `prefix=[${ctx.prefix}]`,
  });
  const post = command({
    name: 'post',
    description: 'Returns a sent message',
    run: (ctx) => ctx.bot.messages.send(ctx.channelId, 'posted'),
  });
  const slashy = command({
    name: 'slashy',
    description: 'Only slash below',
    subcommands: {
      one: subcommand({ description: 'One', text: false, run: () => 'x' }),
    },
  });
  const bot = await startBot({
    commands: {
      list: [guarded, where, post, slashy],
      text: { prefix: '!' },
    },
  });

  push(bot, 'MESSAGE_CREATE', message('!guarded'));
  await settle(bot);
  assert.deepEqual(sent(), ['owner only']);
  assert.deepEqual(ran, []);

  calls = [];
  push(bot, 'MESSAGE_CREATE', message(`<@${BOT_ID}> where`));
  await settle(bot);
  assert.deepEqual(sent(), [`prefix=[<@${BOT_ID}> ]`]);

  calls = [];
  push(bot, 'MESSAGE_CREATE', message('!post'));
  await settle(bot);
  assert.deepEqual(sent(), ['posted'], 'a returned message is not sent twice');

  calls = [];
  push(bot, 'MESSAGE_CREATE', message('!slashy'));
  await settle(bot);
  assert.deepEqual(sent(), ['Use `/slashy` instead.']);
  await bot.stop();

  assert.throws(
    () =>
      new InteractionEndpointClass(
        { publicKey: 'a'.repeat(64), deferAfter: 3000 },
        () => undefined,
        silent,
      ),
    /deferAfter/,
  );
});
