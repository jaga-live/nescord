import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Logger } from '@nescord/rest';
import type { GuildMessageDto, InteractionDto } from '@nescord/ws';
import { createBot } from '../bot';
import type { InteractionCallback } from '../interactions';
import type {
  BusMessage,
  CollectorBus,
  InteractionRef,
  MessageWait,
} from './bus';
import {
  Collectors,
  parseWaitId,
  type CollectorAnswer,
  type CollectorsDeps,
} from './collectors';

const silent: Logger = { info() {}, warn() {}, error() {} };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** What Redis is to real pods: the message-wait hash and one channel per pod. */
class Hub {
  readonly waits = new Map<string, MessageWait>();
  readonly pods = new Map<string, (message: BusMessage) => void>();
}

let pods = 0;

class FakeBus implements CollectorBus {
  readonly podId = `pod${++pods}`;
  failing = false;

  constructor(private readonly hub: Hub) {}

  async start(receive: (message: BusMessage) => void) {
    this.hub.pods.set(this.podId, receive);
  }

  async send(pod: string, message: BusMessage) {
    this.fail();

    const receive = this.hub.pods.get(pod);

    receive?.(clone(message));

    return Boolean(receive);
  }

  async addMessageWait(wait: MessageWait) {
    this.fail();
    this.hub.waits.set(`${wait.pod}.${wait.id}`, wait);
    this.broadcast({ t: 'wait', wait });
  }

  async removeMessageWait(pod: string, id: string) {
    this.hub.waits.delete(`${pod}.${id}`);
    this.broadcast({ t: 'end', pod, id });
  }

  async messageWaits() {
    return [...this.hub.waits.values()];
  }

  async close() {
    this.hub.pods.delete(this.podId);
  }

  private broadcast(message: BusMessage) {
    for (const receive of this.hub.pods.values()) {
      receive(clone(message));
    }
  }

  private fail() {
    if (this.failing) {
      throw new Error('redis is down');
    }
  }
}

interface Answered {
  interaction: InteractionRef;
  body: InteractionCallback;
}

interface PodOptions {
  hub?: Hub;
  expired?: CollectorAnswer;
  denied?: CollectorAnswer;
  shared?: boolean;
  /** This pod holds the HTTP request of every interaction it receives. */
  http?: boolean;
  errors?: string[];
}

function pod(options: PodOptions = {}) {
  /** Answers sent to Discord from this pod (not relayed). */
  const answered: Answered[] = [];
  /** Answers another pod relayed to this one's HTTP request. */
  const overHttp: Answered[] = [];
  const bus = options.hub && new FakeBus(options.hub);
  const deps: CollectorsDeps = {
    // What bot.respond does: relay when another pod holds the HTTP request.
    respond: async (interaction, body) => {
      if (!(await collectors.relay(interaction, body))) {
        answered.push({ interaction, body });
      }
    },
    answerHere: async (interaction, body) =>
      void overHttp.push({ interaction, body }),
    holds: () => Boolean(options.http),
    logger: {
      ...silent,
      error: (message) => void options.errors?.push(message),
    },
    shared: Boolean(options.shared),
    bus,
    expired: options.expired,
    denied: options.denied,
  };
  const collectors = new Collectors(deps);

  return { collectors, answered, overHttp, bus };
}

async function connected(hub: Hub, options: PodOptions = {}) {
  const p = pod({ ...options, hub });

  await p.collectors.start();

  return p;
}

const message = (
  channelId: string,
  authorId: string,
  extra: object = {},
): GuildMessageDto =>
  ({
    id: `m${Math.random()}`,
    channelId,
    authorId,
    author: { id: authorId, bot: false },
    content: 'hi',
    ...extra,
  }) as unknown as GuildMessageDto;
const click = (
  customId: string,
  userId: string,
  extra: object = {},
): InteractionDto =>
  ({
    id: `i${Math.random()}`,
    type: 3,
    token: 't',
    applicationId: 'app',
    user: { id: userId },
    message: { id: 'msg1' },
    data: { customId },
    ...extra,
  }) as unknown as InteractionDto;
const submit = (customId: string, userId: string): InteractionDto =>
  click(customId, userId, { type: 5, message: null });
const content = (answer: Answered) =>
  (answer.body.data as { content: string }).content;

test('awaitMessage resolves with the next message from that author in that channel', async () => {
  const { collectors } = pod();
  const wait = collectors.awaitMessage({ channelId: 'c1', userId: 'u1' });

  await collectors.onMessage(message('c2', 'u1'));
  await collectors.onMessage(message('c1', 'u2'));
  await collectors.onMessage(
    message('c1', 'u1', { author: { id: 'u1', bot: true } }),
  );

  const answer = message('c1', 'u1', { content: 'yes' });

  await collectors.onMessage(answer);
  assert.equal((await wait)?.content, 'yes');
  assert.equal(collectors.size, 0);
});

test('a wait without userId takes anyone, and the filter decides', async () => {
  const { collectors } = pod();
  const wait = collectors.awaitMessage({
    channelId: 'c1',
    filter: (m) => m.content === 'pick me',
  });

  await collectors.onMessage(message('c1', 'u1', { content: 'no' }));
  await collectors.onMessage(message('c1', 'u2', { content: 'pick me' }));
  assert.equal((await wait)?.authorId, 'u2');
});

test('a filter that throws rejects the event and the wait goes on', async () => {
  const { collectors } = pod();
  const wait = collectors.awaitMessage({
    channelId: 'c1',
    timeout: 80,
    filter: (m) => {
      if (m.content === 'boom') {
        throw new Error('filter bug');
      }

      return true;
    },
  });

  await collectors.onMessage(message('c1', 'u1', { content: 'boom' }));
  await collectors.onMessage(message('c1', 'u1', { content: 'ok' }));
  assert.equal((await wait)?.content, 'ok');
});

test('a timeout resolves null; a bad timeout throws at once', async () => {
  const { collectors } = pod();

  assert.equal(
    await collectors.awaitMessage({ channelId: 'c1', timeout: 20 }),
    null,
  );
  assert.throws(
    () => collectors.awaitMessage({ channelId: 'c1', timeout: 0 }),
    RangeError,
  );
});

test('awaitComponent resolves with the click, its custom id set back to the name', async () => {
  const { collectors, answered } = pod();
  const wait = collectors.awaitComponent({ userId: 'u1' });
  const yes = wait.customId('yes');
  const no = wait.customId('no');

  assert.notEqual(yes, no);
  assert.equal(parseWaitId(yes)?.name, 'yes');
  assert.equal(parseWaitId('yes'), undefined);

  // Not a nescord id: left to your own handlers, no answer.
  await collectors.onInteraction(click('yes', 'u1'));
  assert.equal(answered.length, 0);

  // Someone else, or a modal submit on a button's wait: turned down.
  await collectors.onInteraction(click(no, 'u2'));
  await collectors.onInteraction(submit(no, 'u1'));
  assert.deepEqual(answered.map(content), [
    "This isn't for you.",
    "This isn't for you.",
  ]);
  assert.equal((answered[0].body.data as { flags: number }).flags, 64);

  const clicked = click(no, 'u1');

  await collectors.onInteraction(clicked);

  const result = await wait;

  assert.equal(result?.id, clicked.id);
  assert.equal(result?.data.customId, 'no');
  assert.equal(answered.length, 2, 'the waiting code answers the click');
});

test('awaitModal resolves with the submit, not a click with the same id', async () => {
  const { collectors } = pod();
  const wait = collectors.awaitModal({ userId: 'u1' });
  const id = wait.customId();

  await collectors.onInteraction(click(id, 'u1'));

  const sent = submit(id, 'u1');

  await collectors.onInteraction(sent);
  assert.equal((await wait)?.id, sent.id);
  assert.equal((await wait)?.data.customId, '');
});

test('custom ids keep within 100 characters', () => {
  const { collectors } = pod();
  const wait = collectors.awaitComponent({ timeout: 10 });

  assert.ok(wait.customId('x'.repeat(75)).length <= 100);
  assert.throws(() => wait.customId('x'.repeat(95)), /too long/);
});

test('a loop can wait again right after a click', async () => {
  const { collectors } = pod();
  const seen: string[] = [];
  let current = collectors.awaitComponent({ timeout: 500 });
  const loop = (async () => {
    for (let n = 0; n < 3; n++) {
      const i = await current;

      seen.push(i?.id ?? 'none');
      current = collectors.awaitComponent({ timeout: 500 });
    }
  })();

  for (const id of ['a', 'b', 'c']) {
    await sleep(5);
    await collectors.onInteraction(
      click(current.customId('next'), 'u1', { id }),
    );
  }

  await loop;
  assert.deepEqual(seen, ['a', 'b', 'c']);
});

test('a click after its wait ended gets the expired answer', async () => {
  const { collectors, answered } = pod();
  const timedOut = collectors.awaitComponent({ timeout: 10 });

  await timedOut;
  await collectors.onInteraction(click(timedOut.customId('ok'), 'u1'));

  const done = collectors.awaitComponent();

  await collectors.onInteraction(click(done.customId('ok'), 'u1'));
  await done;
  await collectors.onInteraction(click(done.customId('ok'), 'u1'));

  assert.deepEqual(answered.map(content), [
    'This has expired. Run the command again.',
    'This has expired. Run the command again.',
  ]);
  assert.equal(answered[0].body.type, 4);
  assert.equal((answered[0].body.data as { flags: number }).flags, 64);
});

test('a click on a button from before a restart gets the expired answer', async () => {
  const before = pod();
  const id = before.collectors.awaitComponent({ timeout: 10 }).customId('ok');
  const after = pod();

  await after.collectors.onInteraction(click(id, 'u1'));
  assert.equal(after.answered.length, 1);
  assert.match(content(after.answered[0]), /expired/);
});

test('the expired and denied answers can be replaced or turned off', async () => {
  const custom = pod({
    expired: (i) => `Gone, ${i.user.id}`,
    denied: 'Not yours',
  });
  const ended = custom.collectors.awaitModal({ timeout: 10 });

  await ended;
  await custom.collectors.onInteraction(submit(ended.customId('m'), 'u9'));

  const open = custom.collectors.awaitModal({ userId: 'u1', timeout: 50 });

  await custom.collectors.onInteraction(submit(open.customId('m'), 'u9'));
  assert.deepEqual(custom.answered.map(content), ['Gone, u9', 'Not yours']);

  const silence = pod({ expired: null, denied: null });
  const closed = silence.collectors.awaitModal({ timeout: 10 });

  await closed;
  await silence.collectors.onInteraction(submit(closed.customId('m'), 'u9'));
  assert.equal(silence.answered.length, 0);
});

test('close resolves every open wait with null', async () => {
  const { collectors } = pod();
  const waits = [
    collectors.awaitMessage({ channelId: 'c1' }),
    collectors.awaitComponent(),
  ];

  await collectors.close();
  assert.deepEqual(await Promise.all(waits), [null, null]);
  assert.equal(await collectors.awaitMessage({ channelId: 'c1' }), null);
});

test('drain waits for open waits to finish, up to its limit', async () => {
  const { collectors } = pod();
  const wait = collectors.awaitComponent();
  const id = wait.customId('ok');
  let drained = false;
  const draining = collectors.drain(5_000).then(() => (drained = true));

  await sleep(10);
  assert.equal(drained, false);
  await collectors.onInteraction(click(id, 'u1'));
  await draining;
  assert.ok(await wait);

  collectors.awaitComponent();

  const started = Date.now();

  await collectors.drain(30);
  assert.ok(Date.now() - started >= 25);
  assert.equal(collectors.size, 1);
  await collectors.close();
});

test('a worker without a bus refuses to wait', () => {
  const { collectors } = pod({ shared: true });

  assert.throws(
    () => collectors.awaitMessage({ channelId: 'c1' }),
    /collectors\.client/,
  );
  assert.throws(() => collectors.awaitComponent(), /collectors\.client/);
});

test('another replica sends a click straight to the replica that waits', async () => {
  const hub = new Hub();
  const a = await connected(hub);
  const b = await connected(hub);
  const wait = a.collectors.awaitComponent({ userId: 'u1' });

  assert.equal(hub.waits.size, 0, 'clicks need nothing stored');

  // Discord's event reached replica b; replica a holds the promise.
  const clicked = click(wait.customId('go'), 'u1');

  await b.collectors.onInteraction(clicked);
  assert.equal((await wait)?.data.customId, 'go');
  assert.equal(b.answered.length, 0);
});

test('a click for a replica that is gone, or when Redis fails, gets the expired answer', async () => {
  const hub = new Hub();
  const a = await connected(hub);
  const b = await connected(hub);
  const wait = a.collectors.awaitComponent({ timeout: 5_000 });

  // Replica a restarts: nothing listens on its channel any more.
  hub.pods.delete(a.bus!.podId);
  await b.collectors.onInteraction(click(wait.customId('go'), 'u1'));
  assert.equal(b.answered.length, 1);
  await a.collectors.close();

  const c = await connected(hub);
  const other = c.collectors.awaitComponent();

  b.bus!.failing = true;
  await b.collectors.onInteraction(click(other.customId('go'), 'u1'));
  assert.equal(b.answered.length, 2);
  await c.collectors.close();
});

test('the replica holding an HTTP request sends the first answer', async () => {
  const hub = new Hub();
  const a = await connected(hub);
  const b = await connected(hub, { http: true });
  const wait = a.collectors.awaitComponent({ userId: 'u1' });

  // Turned down on a; the denied answer goes back to b's HTTP response.
  await b.collectors.onInteraction(click(wait.customId('go'), 'u2'));
  await sleep(5);
  assert.equal(b.overHttp.length, 1);
  assert.equal(content(b.overHttp[0]), "This isn't for you.");

  await b.collectors.onInteraction(click(wait.customId('go'), 'u1'));

  const clicked = await wait;

  await a.collectors.relay(clicked!, { type: 7, data: { content: 'Done' } });
  await sleep(5);
  assert.deepEqual(b.overHttp[1].body, { type: 7, data: { content: 'Done' } });
  assert.equal(b.overHttp[1].interaction.id, clicked!.id);
  assert.equal(
    await a.collectors.relay(clicked!, { type: 4 }),
    false,
    'only the first answer is relayed',
  );
  assert.equal(a.answered.length + b.answered.length, 0);
});

test('a filter runs on the replica that waits, and a rejected message keeps the wait open', async () => {
  const hub = new Hub();
  const a = await connected(hub);
  const b = await connected(hub);
  const wait = a.collectors.awaitMessage({
    channelId: 'c1',
    userId: 'u1',
    filter: (m) => m.content === 'yes',
  });

  await sleep(5);
  await b.collectors.onMessage(message('c1', 'u1', { content: 'no' }));
  await b.collectors.onMessage(message('c1', 'u1', { content: 'yes' }));
  assert.equal((await wait)?.content, 'yes');
  await sleep(5);
  assert.equal(hub.waits.size, 0, 'the wait is removed once answered');
});

test('a message reaches every replica waiting for it; a replica that starts later learns the waits', async () => {
  const hub = new Hub();
  const a = await connected(hub);
  const b = await connected(hub);
  const first = a.collectors.awaitMessage({ channelId: 'c1' });
  const second = b.collectors.awaitMessage({ channelId: 'c1', userId: 'u1' });

  await sleep(5);

  const late = await connected(hub);

  await late.collectors.onMessage(message('c1', 'u1', { content: 'both' }));
  assert.equal((await first)?.content, 'both');
  assert.equal((await second)?.content, 'both');
  assert.equal(late.answered.length, 0, 'messages never get an answer');
});

test('a message wait that cannot be shared ends with null instead of throwing', async () => {
  const hub = new Hub();
  const errors: string[] = [];
  const a = await connected(hub, { errors });

  a.bus!.failing = true;
  assert.equal(await a.collectors.awaitMessage({ channelId: 'c1' }), null);
  assert.deepEqual(errors, ['collector wait could not be shared']);
});

test('waiting needs the event to be forwarded', () => {
  const bot = createBot({
    token: 't',
    events: [],
    logger: silent,
  });

  assert.throws(() => bot.awaitMessage({ channelId: 'c1' }), /MessageCreate/);
  assert.throws(() => bot.awaitComponent(), /InteractionCreate/);
});
