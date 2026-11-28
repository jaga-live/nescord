import assert from 'node:assert/strict';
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
      ],
    ];
  }

  if ((m = path.match(/^\/guilds\/\d+\/members\/(\d+)$/))) {
    return [
      200,
      {
        user: { id: m[1], username: 'm' },
        roles:
          m[1] === BOT_ID ? [MOD_ROLE] : m[1] === OTHER ? [ADMIN_ROLE] : [],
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
    await Checks.hasPermissions(bot, GUILD, BOT_ID, ['ManageChannels']),
    true,
  );
  assert.equal(
    await Checks.hasPermissions(
      bot,
      GUILD,
      BOT_ID,
      [PermissionFlagsBits.ManageChannels],
      CHANNEL,
    ),
    true,
  );
  assert.equal(
    await Checks.hasPermissions(bot, GUILD, BOT_ID, ['BanMembers']),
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
