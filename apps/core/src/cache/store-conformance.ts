import assert from 'node:assert/strict';
import type { CacheStore } from './store';

type TestFn = (name: string, fn: () => Promise<void>) => unknown;

export interface ConformanceOptions {
  /** The test registrar of your runner, e.g. `test` from `node:test`. */
  test: TestFn;
  /**
   * Creates a fresh, empty store for each test. Drivers that share a server (Redis, Mongo)
   * should use a unique namespace or database per call.
   */
  create: () => CacheStore | Promise<CacheStore>;
  /** TTL used by expiry tests, in ms. Remote stores with coarse expiry may need a larger value. Default 60. */
  shortTtlMs?: number;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Behaviour every CacheStore driver must share. Run it against each driver
 * (memory, Redis, Mongo, ...) so they stay interchangeable.
 */
export function runCacheStoreConformance(
  label: string,
  options: ConformanceOptions,
): void {
  const shortTtl = options.shortTtlMs ?? 60;
  const waitPastTtl = shortTtl * 3;
  const check = (name: string, fn: (store: CacheStore) => Promise<void>) =>
    options.test(`${label}: ${name}`, async () => {
      const store = await options.create();

      await fn(store);
      await store.clear();
      await store.close();
    });

  check('returns undefined for a missing key', async (store) => {
    assert.equal(await store.get('missing'), undefined);
  });

  check(
    'round-trips strings, numbers, booleans, null, arrays and nested objects',
    async (store) => {
      const values: unknown[] = [
        'text',
        42,
        0,
        false,
        null,
        [1, 'two', { three: 3 }],
        {
          id: '1',
          author: { id: '2', roleIds: ['a', 'b'] },
          nested: { deep: { ok: true } },
        },
      ];

      for (const [i, value] of values.entries()) {
        await store.set(`k${i}`, value);
        assert.deepEqual(await store.get(`k${i}`), value, `value #${i}`);
      }
    },
  );

  check('stores values with JSON semantics', async (store) => {
    await store.set('k', {
      dropped: undefined,
      inArray: [undefined, 1],
      date: new Date('2026-01-02T03:04:05.000Z'),
      nan: Number.NaN,
      negZero: -0,
      big: 2 ** 53 - 1,
      float: 0.1 + 0.2,
    });
    assert.deepEqual(await store.get('k'), {
      inArray: [null, 1],
      date: '2026-01-02T03:04:05.000Z',
      nan: null,
      negZero: 0,
      big: 2 ** 53 - 1,
      float: 0.1 + 0.2,
    });
  });

  check('rejects values JSON cannot store', async (store) => {
    await assert.rejects(() => store.set('fn', () => 1), TypeError);
    await assert.rejects(() => store.set('big', BigInt(1)), TypeError);
    await assert.rejects(() => store.setMany([['u', undefined]]), TypeError);
    assert.equal(await store.get('fn'), undefined);
  });

  check('keeps empty, unicode and odd field names exactly', async (store) => {
    const value = {
      '': '',
      'dot.key': 1,
      $dollar: 2,
      'ünïcødé 🙂': ['', {}, []],
      nested: { a: { b: { c: { d: { e: 'deep' } } } } },
    };

    await store.set('', value);
    assert.deepEqual(await store.get(''), value);
    await store.set('empty', {});
    assert.deepEqual(await store.get('empty'), {});
  });

  check('setMany with a repeated key keeps the last value', async (store) => {
    await store.setMany<unknown>([
      ['k', 1],
      ['other', 'x'],
      ['k', 2],
    ]);
    assert.equal(await store.get('k'), 2);
  });

  check('getMany handles repeated and missing keys', async (store) => {
    await store.set('a', 1);
    const found = await store.getMany(['a', 'a', 'nope']);

    assert.deepEqual([...found.entries()], [['a', 1]]);
  });

  check('a key can be set again after delete and clear', async (store) => {
    await store.set('k', 1);
    await store.delete('k');
    await store.set('k', 2);
    assert.equal(await store.get('k'), 2);
    await store.clear();
    await store.set('k', 3);
    assert.equal(await store.get('k'), 3);
  });

  check('set overwrites the previous value', async (store) => {
    await store.set('k', 'first');
    await store.set('k', 'second');
    assert.equal(await store.get('k'), 'second');
  });

  check('rejects undefined values', async (store) => {
    await assert.rejects(() => store.set('k', undefined), TypeError);
    assert.equal(await store.get('k'), undefined);
  });

  check('returns copies, not references', async (store) => {
    await store.set('k', { list: [1] });
    const first = await store.get<{ list: number[] }>('k');

    first!.list.push(2);
    assert.deepEqual(await store.get('k'), { list: [1] });
  });

  check(
    'does not keep a reference to the object passed to set',
    async (store) => {
      const source = { n: 1 };

      await store.set('k', source);
      source.n = 2;
      assert.deepEqual(await store.get('k'), { n: 1 });
    },
  );

  check('delete reports whether the key existed', async (store) => {
    await store.set('k', 1);
    assert.equal(await store.delete('k'), true);
    assert.equal(await store.delete('k'), false);
    assert.equal(await store.get('k'), undefined);
  });

  check('entries expire after their ttl', async (store) => {
    await store.set('k', 'v', { ttl: shortTtl });
    assert.equal(await store.get('k'), 'v');
    await sleep(waitPastTtl);
    assert.equal(await store.get('k'), undefined);
  });

  check('entries without a ttl do not expire', async (store) => {
    await store.set('k', 'v');
    await sleep(waitPastTtl);
    assert.equal(await store.get('k'), 'v');
  });

  check('ttl 0 stores without expiry', async (store) => {
    await store.set('k', 'v', { ttl: 0 });
    await sleep(waitPastTtl);
    assert.equal(await store.get('k'), 'v');
  });

  check('setting again without a ttl clears the earlier ttl', async (store) => {
    await store.set('k', 'v', { ttl: shortTtl });
    await store.set('k', 'v2');
    await sleep(waitPastTtl);
    assert.equal(await store.get('k'), 'v2');
  });

  check('setMany entries take the ttl of the call', async (store) => {
    await store.setMany([['short', 1]], { ttl: shortTtl });
    await store.setMany([['long', 2]]);
    await sleep(waitPastTtl);
    assert.equal(await store.get('short'), undefined);
    assert.equal(await store.get('long'), 2);
  });

  check('expired keys are absent from deleteMany counts', async (store) => {
    await store.set('live', 1);
    await store.set('dead', 2, { ttl: shortTtl });
    await sleep(waitPastTtl);
    assert.equal(await store.deleteMany(['live', 'dead']), 1);
  });

  check('an expired key counts as missing for delete', async (store) => {
    await store.set('k', 'v', { ttl: shortTtl });
    await sleep(waitPastTtl);
    assert.equal(await store.delete('k'), false);
  });

  check('getMany returns only the keys that exist', async (store) => {
    await store.set('a', 1);
    await store.set('b', 2);
    const found = await store.getMany<number>(['a', 'missing', 'b']);

    assert.deepEqual([...found.entries()].sort(), [
      ['a', 1],
      ['b', 2],
    ]);
    assert.equal((await store.getMany([])).size, 0);
  });

  check('getMany skips expired keys', async (store) => {
    await store.set('keep', 1);
    await store.set('gone', 2, { ttl: shortTtl });
    await sleep(waitPastTtl);
    const found = await store.getMany<number>(['keep', 'gone']);

    assert.deepEqual([...found.keys()], ['keep']);
  });

  check(
    'setMany stores every entry, with a shared ttl when given',
    async (store) => {
      await store.setMany([
        ['a', 1],
        ['b', 2],
      ]);
      assert.equal(await store.get('a'), 1);
      assert.equal(await store.get('b'), 2);

      await store.setMany(
        [
          ['t1', 1],
          ['t2', 2],
        ],
        { ttl: shortTtl },
      );
      await sleep(waitPastTtl);
      assert.equal(await store.get('t1'), undefined);
      assert.equal(await store.get('t2'), undefined);
      assert.equal(await store.get('a'), 1);
    },
  );

  check(
    'deleteMany returns how many existing keys it removed',
    async (store) => {
      await store.setMany([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]);
      assert.equal(await store.deleteMany(['a', 'b', 'nope']), 2);
      assert.equal(await store.get('a'), undefined);
      assert.equal(await store.get('c'), 3);
      assert.equal(await store.deleteMany([]), 0);
    },
  );

  check(
    'clear(prefix) removes only keys starting with the prefix',
    async (store) => {
      await store.setMany([
        ['member:1:a', 1],
        ['member:1:b', 2],
        ['member:2:a', 3],
        ['role:1:a', 4],
      ]);
      await store.clear('member:1:');
      assert.equal(await store.get('member:1:a'), undefined);
      assert.equal(await store.get('member:1:b'), undefined);
      assert.equal(await store.get('member:2:a'), 3);
      assert.equal(await store.get('role:1:a'), 4);
    },
  );

  check('clear() removes everything', async (store) => {
    await store.setMany([
      ['a', 1],
      ['b', 2],
    ]);
    await store.clear();
    assert.equal(await store.get('a'), undefined);
    assert.equal(await store.get('b'), undefined);
  });

  check(
    'treats glob and regex characters in keys and prefixes literally',
    async (store) => {
      await store.setMany([
        ['a*:1', 1],
        ['ab:1', 2],
        ['a.b:1', 3],
        ['axb:1', 4],
        ['[x]:1', 5],
        ['x:1', 6],
      ]);
      await store.clear('a*');
      assert.equal(await store.get('a*:1'), undefined);
      assert.equal(await store.get('ab:1'), 2);

      await store.clear('a.');
      assert.equal(await store.get('a.b:1'), undefined);
      assert.equal(await store.get('axb:1'), 4);

      await store.clear('[x]');
      assert.equal(await store.get('[x]:1'), undefined);
      assert.equal(await store.get('x:1'), 6);
    },
  );

  check('supports unusual key characters', async (store) => {
    const keys = [
      'with space',
      'slash/key',
      'emoji-🙂',
      'percent%20',
      'quote"\'',
      'a'.repeat(300),
    ];

    for (const key of keys) {
      await store.set(key, key);
    }

    for (const key of keys) {
      assert.equal(await store.get(key), key, key.slice(0, 20));
    }
  });

  check('handles large values', async (store) => {
    const big = {
      text: 'x'.repeat(200_000),
      list: Array.from({ length: 1000 }, (_, i) => ({ i })),
    };

    await store.set('big', big);
    assert.deepEqual(await store.get('big'), big);
  });

  check('is consistent under concurrent writes and reads', async (store) => {
    await Promise.all(
      Array.from({ length: 200 }, (_, i) => store.set(`k${i}`, i)),
    );
    const values = await Promise.all(
      Array.from({ length: 200 }, (_, i) => store.get(`k${i}`)),
    );

    assert.deepEqual(
      values,
      Array.from({ length: 200 }, (_, i) => i),
    );
  });

  check('close can be called twice', async (store) => {
    await store.close();
    await store.close();
  });

  check(
    'increment (when supported) counts atomically and expires',
    async (store) => {
      if (!store.increment) {
        return;
      }

      const counts = await Promise.all(
        Array.from({ length: 20 }, () => store.increment!('n', shortTtl * 2)),
      );

      assert.deepEqual(
        counts.map((c) => c.count).sort((a, b) => a - b),
        Array.from({ length: 20 }, (_, i) => i + 1),
      );
      assert.ok(counts.every((c) => c.ttl > 0 && c.ttl <= shortTtl * 2));
      assert.equal(await store.get('n'), 20);
      assert.equal((await store.increment('n', shortTtl * 2, -1)).count, 19);
      assert.equal(await store.get('n'), 19);
      assert.deepEqual(await store.increment('never', shortTtl, -1), {
        count: 0,
        ttl: 0,
      });
      assert.equal(await store.get('never'), undefined);
      await sleep(shortTtl * 4);
      assert.deepEqual(await store.increment('n', shortTtl, -1), {
        count: 0,
        ttl: 0,
      });
      assert.equal((await store.increment('n', shortTtl * 2)).count, 1);
    },
  );
}
