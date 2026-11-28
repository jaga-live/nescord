import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebSocketShardEvents } from '@discordjs/ws';
import { Gateway } from './gateway';

const silent = { info() {}, warn() {}, error() {} };

function gateway(logged: string[] = []) {
  return new Gateway(
    {
      token: 't',
      logger: { ...silent, error: (message) => void logged.push(message) },
    },
    () => undefined,
  );
}

test('refused intents reject connect() with a readable error and log the hint', async () => {
  const logged: string[] = [];
  const gw = gateway(logged);

  gw.manager.connect = async () => {
    gw.manager.emit(
      WebSocketShardEvents.Error,
      new Error('Used disallowed intents'),
      0,
    );

    // @discordjs/ws can reject with nothing at all
    throw undefined;
  };

  await assert.rejects(gw.connect(), (err: Error) => {
    assert.match(err.message, /close code 4014/);
    assert.match((err.cause as Error).message, /disallowed intents/);

    return true;
  });
  assert.match(logged[0], /close code 4014/);
});

test('a non-Error rejection is wrapped so start() never fails with undefined', async () => {
  const gw = gateway();

  gw.manager.connect = () => Promise.reject(undefined);
  await assert.rejects(gw.connect(), (err: Error) => {
    assert.ok(err instanceof Error);
    assert.equal(err.message, 'Gateway connection failed');

    return true;
  });
});

test('a real Error from connect() passes through unchanged', async () => {
  const gw = gateway();
  const boom = new Error('boom');

  gw.manager.connect = () => Promise.reject(boom);
  await assert.rejects(gw.connect(), (err) => err === boom);
});

test('packets carry the shard id, and the shard count once READY arrived', () => {
  const packets: Array<{ t: string; s: number; n?: number }> = [];
  const gw = new Gateway(
    { token: 't', logger: silent },
    (p) => void packets.push(p),
  );
  const dispatch = (t: string, d: unknown, shardId: number) =>
    gw.manager.emit(WebSocketShardEvents.Dispatch, { t, d } as never, shardId);

  dispatch('READY', { shard: [3, 8], user: {}, application: {} }, 3);
  dispatch('MESSAGE_CREATE', {}, 3);

  assert.deepEqual(
    packets.map(({ t, s, n }) => ({ t, s, n })),
    [
      { t: 'READY', s: 3, n: 8 },
      { t: 'MESSAGE_CREATE', s: 3, n: 8 },
    ],
  );
});
