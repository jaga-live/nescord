import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDuration } from './duration';
import { MemoryStore } from './memory-store';
import { scopeStore } from './scoped-store';
import { runCacheStoreConformance } from './store-conformance';

runCacheStoreConformance('MemoryStore', {
  test,
  create: () => new MemoryStore(),
});

runCacheStoreConformance('scopeStore(MemoryStore)', {
  test,
  create: () => scopeStore(new MemoryStore(), 'member'),
});

function clockStore(
  options: ConstructorParameters<typeof MemoryStore>[0] = {},
) {
  let time = 1_000_000;
  const store = new MemoryStore({
    sweepInterval: 0,
    ...options,
    now: () => time,
  });

  return { store, advance: (ms: number) => (time += ms) };
}

test('MemoryStore: default ttl applies when set has none, and ttl 0 opts out', async () => {
  const { store, advance } = clockStore({ ttl: '10m' });

  await store.set('default', 1);
  await store.set('forever', 2, { ttl: 0 });
  await store.set('custom', 3, { ttl: '1s' });

  advance(2_000);
  assert.equal(await store.get('custom'), undefined);
  assert.equal(await store.get('default'), 1);

  advance(10 * 60_000);
  assert.equal(await store.get('default'), undefined);
  assert.equal(await store.get('forever'), 2);
});

test('MemoryStore: evicts the least recently used entry at maxSize', async () => {
  const { store } = clockStore({ maxSize: 3 });

  await store.setMany([
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
  await store.get('a');
  await store.set('d', 4);

  assert.equal(await store.get('b'), undefined, 'b was least recently used');
  assert.equal(await store.get('a'), 1);
  assert.equal(await store.get('c'), 3);
  assert.equal(await store.get('d'), 4);
  assert.equal(store.size, 3);
});

test('MemoryStore: a full store stays fast to write to', async () => {
  const store = new MemoryStore({ maxSize: 50_000, ttl: '10m' });

  for (let i = 0; i < 50_000; i++) {
    await store.set(`fill:${i}`, i);
  }

  const started = performance.now();

  for (let i = 0; i < 2_000; i++) {
    await store.set(`more:${i}`, i);
  }

  assert.ok(performance.now() - started < 500, 'no full scan per insert');
  assert.equal(store.size, 50_000);
  await store.close();
});

test('MemoryStore: sweep removes expired entries that were never read', async () => {
  const { store, advance } = clockStore();

  await store.setMany(
    [
      ['a', 1],
      ['b', 2],
    ],
    { ttl: '1s' },
  );
  await store.set('c', 3);
  advance(2_000);

  assert.equal(store.sweep(), 2);
  assert.equal(store.size, 1);
});

test('MemoryStore: clone:false returns the stored reference', async () => {
  const { store } = clockStore({ clone: false });
  const value = { n: 1 };

  await store.set('k', value);
  assert.equal(await store.get('k'), value);
});

test('MemoryStore: rejects an invalid maxSize', () => {
  assert.throws(() => new MemoryStore({ maxSize: 0 }), RangeError);
  assert.throws(() => new MemoryStore({ maxSize: 1.5 }), RangeError);
});

test('scopeStore: namespaces are isolated and clear only affects its own', async () => {
  const base = new MemoryStore({ sweepInterval: 0 });
  const members = scopeStore(base, 'member');
  const roles = scopeStore(base, 'role');

  await members.set('1', 'm1');
  await roles.set('1', 'r1');
  assert.equal(await members.get('1'), 'm1');
  assert.equal(await roles.get('1'), 'r1');
  assert.equal(await base.get('member:1'), 'm1');

  await members.clear();
  assert.equal(await members.get('1'), undefined);
  assert.equal(await roles.get('1'), 'r1');
});

test('parseDuration: numbers and unit strings', () => {
  assert.equal(parseDuration(250), 250);
  assert.equal(parseDuration('500ms'), 500);
  assert.equal(parseDuration('30s'), 30_000);
  assert.equal(parseDuration('10m'), 600_000);
  assert.equal(parseDuration('12h'), 43_200_000);
  assert.equal(parseDuration('30d'), 2_592_000_000);
  assert.equal(parseDuration('1.5s'), 1_500);
});

test('parseDuration: rejects bad input', () => {
  assert.throws(() => parseDuration(-1), RangeError);
  assert.throws(() => parseDuration(Number.NaN), RangeError);
  assert.throws(() => parseDuration('10 minutes'), RangeError);
  assert.throws(() => parseDuration('abc'), RangeError);
});
