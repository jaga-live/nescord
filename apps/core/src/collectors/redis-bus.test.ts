import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { Logger } from '@nescord/rest';
import type { GuildMessageDto, InteractionDto } from '@nescord/ws';
import IORedis from 'ioredis';
import { createClient } from 'redis';
import { createBot, type Bot } from '../bot';
import { memory, type StoreFactory } from '../cache/resource-cache';
import { scopeStore } from '../cache/scoped-store';
import { RedisBus } from './bus';
import { Collectors } from './collectors';

// Skipped without REDIS_URL (`npm run test:stores` sets it).
const { REDIS_URL } = process.env;
const skip = REDIS_URL ? false : 'set REDIS_URL';
const silent: Logger = { info() {}, warn() {}, error() {} };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const message = (content: string) =>
  ({
    id: randomUUID(),
    channelId: 'c1',
    authorId: 'u1',
    author: { id: 'u1', bot: false },
    content,
  }) as unknown as GuildMessageDto;
const click = (customId: string) =>
  ({
    id: randomUUID(),
    type: 3,
    token: 't',
    applicationId: 'app',
    user: { id: 'u1' },
    data: { customId },
  }) as unknown as InteractionDto;
// Workers need a cache store that says it is shared; these tests never read it.
const sharedMemory: StoreFactory = (resource, limits) =>
  Object.assign(scopeStore(memory()(resource, limits), resource), {
    local: false,
  });

type Client = Awaited<ReturnType<typeof connectNodeRedis>>;

const connectNodeRedis = () => createClient({ url: REDIS_URL }).connect();
let nodeRedis: Client;
let ioredis: IORedis;

before(async () => {
  if (!skip) {
    nodeRedis = await connectNodeRedis();
    ioredis = new IORedis(REDIS_URL!);
  }
});

after(async () => {
  if (!skip) {
    await nodeRedis.close();
    ioredis.disconnect();
  }
});

function replicas(client: object, count = 2) {
  const prefix = `test:${randomUUID()}:`;

  return Array.from({ length: count }, () => {
    const answered: unknown[] = [];
    const bus = new RedisBus(client, prefix, silent);
    const collectors = new Collectors({
      respond: async (_interaction, body) => void answered.push(body),
      logger: silent,
      shared: true,
      bus,
    });

    return { collectors, bus, answered, prefix };
  });
}

for (const [name, client] of [
  ['redis (node-redis)', () => nodeRedis],
  ['ioredis', () => ioredis],
] as const) {
  test(
    `${name}: a message reaches the replica that waits, through the filter`,
    { skip },
    async () => {
      const [a, b] = replicas(client());

      await a.collectors.start();
      await b.collectors.start();

      const wait = a.collectors.awaitMessage({
        channelId: 'c1',
        userId: 'u1',
        filter: (m) => m.content === 'yes',
      });

      await sleep(20);
      await b.collectors.onMessage(message('no'));
      await b.collectors.onMessage(message('yes'));
      assert.equal((await wait)?.content, 'yes');
      await a.collectors.close();
      await b.collectors.close();
    },
  );

  test(
    `${name}: a click goes straight to its replica, or gets the expired answer when that replica is gone`,
    { skip },
    async () => {
      const [a, b] = replicas(client());

      await a.collectors.start();
      await b.collectors.start();

      const wait = a.collectors.awaitComponent({ timeout: 5_000 });

      await b.collectors.onInteraction(click(wait.customId('go')));
      assert.equal((await wait)?.data.customId, 'go');

      const next = a.collectors.awaitComponent({ timeout: 5_000 });

      // Replica a stops listening, like a crashed pod.
      await a.bus.close();
      await b.collectors.onInteraction(click(next.customId('go')));
      assert.equal(b.answered.length, 1);
      await a.collectors.close();
      await b.collectors.close();
    },
  );

  test(
    `${name}: a replica that starts later learns the message waits; garbage on the channel is ignored`,
    { skip },
    async () => {
      const [a, b] = replicas(client());

      await a.collectors.start();

      const wait = a.collectors.awaitMessage({ channelId: 'c1' });

      await sleep(20);
      await b.collectors.start();
      await (client() as IORedis).publish?.(
        `${a.prefix}pod:${a.bus.podId}`,
        'not json',
      );
      await b.collectors.onMessage(message('late'));
      assert.equal((await wait)?.content, 'late');
      await sleep(20);
      assert.deepEqual(await b.bus.messageWaits(), []);
      await a.collectors.close();
      await b.collectors.close();
    },
  );

  test(
    `${name}: a stopping worker lets an open wait finish through Redis`,
    { skip },
    async () => {
      const prefix = `test:${randomUUID()}:`;
      const worker = () =>
        createBot({
          token: 't',
          role: 'worker',
          logger: silent,
          cache: { store: sharedMemory },
          collectors: { client: client(), prefix, drain: '5s' },
          split: {
            restUrl: 'http://127.0.0.1:9',
            workerPort: 0,
            secret: 'a-long-enough-test-secret',
          },
        });
      const [a, b] = [worker(), worker()];

      await a.start();
      await b.start();

      const wait = a.awaitComponent();
      const started = Date.now();
      let stopped = false;
      const stopping = a.stop().then(() => (stopped = true));

      await sleep(50);
      assert.equal(stopped, false, 'a waits for the open wait');
      (
        b as unknown as { dispatcher: { push(p: unknown): void } }
      ).dispatcher.push({
        t: 'INTERACTION_CREATE',
        s: 0,
        d: {
          id: randomUUID(),
          type: 3,
          token: 't',
          application_id: 'app',
          user: { id: 'u1', username: 'u1' },
          data: { custom_id: wait.customId('go'), component_type: 2 },
        },
      });
      await stopping;
      assert.equal((await wait)?.data.customId, 'go');
      assert.ok(Date.now() - started < 4_000, 'the drain ended early');
      await (b as Bot).stop();
    },
  );
}
