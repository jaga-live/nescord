import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { RestClient } from './rest-client';
import { RestProxy } from './rest-proxy';
import { route } from './services/base.service';
import type { Logger } from './logger';

const silent: Logger = { info() {}, warn() {}, error() {} };

test('route keeps ids, tokens and encoded emoji, and refuses anything that changes the path', () => {
  assert.equal(
    route`/channels/${'123'}/messages/${456}`,
    '/channels/123/messages/456',
  );
  assert.equal(route`/users/${'@me'}`, '/users/@me');
  assert.equal(
    route`/reactions/${encodeURIComponent('👍')}/${encodeURIComponent('a:1')}`,
    '/reactions/%F0%9F%91%8D/a%3A1',
  );
  assert.equal(
    route`/webhooks/1/${'aW50-ZXJ_hY3.Rpb24'}`,
    '/webhooks/1/aW50-ZXJ_hY3.Rpb24',
  );

  for (const bad of [
    '../../../guilds/2/members/3',
    '..',
    '.',
    '%2e%2e',
    '.%2E',
    '123/reactions',
    '123%2Freactions',
    '123?limit=1',
    '123#x',
    '',
    'a b',
    undefined,
    null,
    {},
  ]) {
    assert.throws(
      () => route`/channels/1/messages/${bad as string}`,
      TypeError,
      String(bad),
    );
  }

  const client = new RestClient({ token: 't' });

  assert.throws(
    () => client.message.delete('1', '../../../guilds/2/members/3'),
    /Not a valid id/,
  );
});

test('through a proxy the client does not retry, and waits longer', () => {
  const direct = new RestClient({ token: 't' });
  const proxied = new RestClient({ token: 't', proxyUrl: 'http://rest:8080' });

  assert.equal(direct.discord.options.retries, 3);
  assert.equal(direct.discord.options.timeout, 15_000);
  assert.equal(proxied.discord.options.retries, 0);
  assert.equal(proxied.discord.options.timeout, 60_000);
});

test('RestProxy drops a queued request whose caller went away', async (t) => {
  const seen: string[] = [];
  const discord = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      seen.push(req.url ?? '');
      // Holds the route's queue so the second call waits behind it.
      setTimeout(
        () =>
          res.writeHead(200, { 'content-type': 'application/json' }).end('{}'),
        300,
      );
    });
  });

  await new Promise<void>((resolve) => discord.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => discord.close(() => resolve())));

  const proxy = new RestProxy({
    port: 0,
    host: '127.0.0.1',
    token: 'bot',
    logger: silent,
    discord: {
      api: `http://127.0.0.1:${(discord.address() as AddressInfo).port}/api`,
    },
  });
  const { port } = await proxy.listen();

  t.after(() => proxy.close());
  const url = `http://127.0.0.1:${port}/api/v10/channels/1/messages`;
  const call = (signal?: AbortSignal) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      signal,
    });
  const first = call();
  const second = assert.rejects(call(AbortSignal.timeout(100)));

  assert.equal((await first).status, 200);
  await second;
  await new Promise((resolve) => setTimeout(resolve, 500));

  assert.deepEqual(seen, ['/api/v10/channels/1/messages']);
});
