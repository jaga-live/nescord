import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { HttpForwarder } from './forwarder';
import type { EventBatch } from './events';
import type { Logger } from './logger';

const silent: Logger = { info() {}, warn() {}, error() {} };

/** A worker that answers 413 above `limit` bytes and records what it accepted. */
async function worker(t: TestContext, limit = Infinity) {
  const bodies: number[] = [];
  const ids: string[] = [];
  const server = createServer((req: IncomingMessage, res) => {
    const chunks: Buffer[] = [];

    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);

      if (body.length > limit) {
        return res.writeHead(413).end();
      }

      bodies.push(body.length);

      for (const p of (JSON.parse(body.toString()) as EventBatch).packets) {
        ids.push((p.d as { id: string }).id);
      }

      res.writeHead(202).end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const { port } = server.address() as AddressInfo;

  return { url: `http://127.0.0.1:${port}/events`, bodies, ids };
}

const packet = (id: number, size: number) => ({
  t: 'GUILD_CREATE',
  s: 0,
  d: { id: String(id), pad: 'x'.repeat(size) },
});

test('batches are limited by bytes as well as by count', async (t) => {
  const w = await worker(t);
  const forwarder = new HttpForwarder({
    url: w.url,
    maxBatchBytes: 2_000,
    logger: silent,
  });

  for (let i = 0; i < 20; i++) {
    forwarder.push(packet(i, 500));
  }

  await forwarder.flush();

  assert.equal(w.ids.length, 20);
  assert.ok(w.bodies.length >= 5, `${w.bodies.length} requests`);
  assert.ok(w.bodies.every((b) => b <= 2_100));
  assert.deepEqual(forwarder.stats(), {
    sent: 20,
    dropped: 0,
    queued: 0,
    queuedBytes: 0,
  });
});

test('a batch the worker refuses as too large is split until it fits', async (t) => {
  const w = await worker(t, 3_000);
  const forwarder = new HttpForwarder({
    url: w.url,
    maxBatchBytes: 1024 * 1024,
    logger: silent,
  });

  for (let i = 0; i < 40; i++) {
    forwarder.push(packet(i, 400));
  }

  // One packet the worker can never take: dropped on its own.
  forwarder.push(packet(99, 10_000));
  await forwarder.flush();

  assert.equal(w.ids.length, 40);
  assert.ok(!w.ids.includes('99'));
  assert.equal(forwarder.stats().sent, 40);
  assert.equal(forwarder.stats().dropped, 1);
});

test('the buffer is capped by bytes, dropping the oldest packets', async () => {
  const forwarder = new HttpForwarder({
    url: 'http://127.0.0.1:1/events',
    retries: 0,
    concurrency: 1,
    maxQueueBytes: 10_000,
    logger: silent,
  });

  for (let i = 0; i < 50; i++) {
    forwarder.push(packet(i, 1_000));
  }

  const { queued, queuedBytes, dropped } = forwarder.stats();

  assert.ok(queuedBytes <= 10_000, `${queuedBytes} bytes queued`);
  assert.equal(queued + dropped, 50);
  await forwarder.flush();
  assert.equal(forwarder.stats().dropped, 50);
});
