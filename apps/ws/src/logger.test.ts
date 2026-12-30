import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultLogger } from './logger';

function capture(log: () => void): Record<string, any> {
  const lines: string[] = [];
  const write = process.stdout.write;

  process.stdout.write = ((chunk: string) =>
    lines.push(chunk) > 0) as typeof process.stdout.write;
  log();
  process.stdout.write = write;

  return JSON.parse(lines[0]);
}

test('the default logger writes values JSON cannot encode instead of throwing', () => {
  const circular: Record<string, unknown> = { a: 1 };

  circular.self = circular;
  const err = Object.assign(new Error('failed', { cause: new Error('root') }), {
    code: 'E_FAIL',
    status: 500n,
    socket: circular,
  });
  const entry = capture(() =>
    defaultLogger.info('hello', { id: 10n, circular, err }),
  );

  assert.equal(entry.msg, 'hello');
  assert.equal(entry.id, '10');
  assert.deepEqual(entry.circular, { a: 1, self: '[Circular]' });
  assert.equal(entry.err.message, 'failed');
  assert.equal(entry.err.code, 'E_FAIL');
  assert.equal(entry.err.status, '500');
  assert.equal(entry.err.socket, undefined);
  assert.equal(entry.err.cause.message, 'root');
});
