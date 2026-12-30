import assert from 'node:assert/strict';
import { it } from 'node:test';

import { MongoStore } from './mongo-store';

it('MongoStore: increment never reports more than the window when calls land out of order', async () => {
  let clock = 1000;
  let count = 0;
  let exp: Date | undefined;
  const pending: Array<() => void> = [];
  const collection = {
    createIndex: async () => 'index',
    findOneAndUpdate: (
      _filter: object,
      update: [{ $set: { exp: { $cond: [unknown, unknown, Date] } } }],
    ) =>
      new Promise((resolve) =>
        pending.push(() => {
          exp ??= update[0].$set.exp.$cond[2];
          resolve({ c: ++count, exp });
        }),
      ),
  };
  const store = new MongoStore({
    db: { collection: () => collection },
    collection: 'counters',
    now: () => clock++,
  });
  const calls = [store.increment('n', 120), store.increment('n', 120)];

  await new Promise((resolve) => setImmediate(resolve));
  // The server applies the later call first, so it sets the expiry.
  pending.reverse().forEach((apply) => apply());

  for (const { ttl } of await Promise.all(calls)) {
    assert.ok(ttl > 0 && ttl <= 120, `ttl ${ttl}`);
  }
});
