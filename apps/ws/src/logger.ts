export interface Logger {
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  debug?(message: string, ...args: unknown[]): void;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const PKG = 'nescord';

function serializeError(err: unknown, depth = 0): Record<string, unknown> {
  if (!(err instanceof Error)) {
    return { value: String(err) };
  }

  const out: Record<string, unknown> = {
    name: err.name,
    message: err.message,
    stack: err.stack,
  };

  // Only plain values: an error can hold sockets, requests or itself.
  for (const [key, value] of Object.entries(err)) {
    if (
      value === null ||
      ['string', 'number', 'boolean', 'bigint'].includes(typeof value)
    ) {
      out[key] = value;
    }
  }

  if (err.cause !== undefined && depth < 3) {
    out.cause = serializeError(err.cause, depth + 1);
  }

  return out;
}

/** JSON that never throws: bigints become strings, repeated objects a marker. */
function stringify(entry: Record<string, unknown>): string {
  const seen = new WeakSet<object>();

  return JSON.stringify(entry, (_key, value: unknown) => {
    if (typeof value === 'bigint') {
      return value.toString();
    }

    if (value instanceof Error) {
      return serializeError(value);
    }

    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) {
        return '[Circular]';
      }

      seen.add(value);
    }

    return value;
  });
}

function emit(level: LogLevel, message: string, args: unknown[]): void {
  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    pkg: PKG,
    msg: message,
  };

  for (const arg of args) {
    if (arg === null || arg === undefined) {
      continue;
    }

    if (arg instanceof Error) {
      entry.err = serializeError(arg);
    } else if (typeof arg === 'object') {
      const obj = arg as Record<string, unknown>;

      if (obj.err instanceof Error) {
        Object.assign(entry, obj, { err: serializeError(obj.err) });
      } else {
        Object.assign(entry, obj);
      }
    } else {
      entry.extra = entry.extra ? `${entry.extra} ${String(arg)}` : String(arg);
    }
  }

  const line = stringify(entry);

  if (level === 'error') {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

/**
 * Default JSON logger used when no `logger` option is supplied.
 */
export const defaultLogger: Logger = {
  info: (msg, ...args) => emit('info', msg, args),
  warn: (msg, ...args) => emit('warn', msg, args),
  error: (msg, ...args) => emit('error', msg, args),
  debug: (msg, ...args) => {
    if (process.env.NESCORD_LOG_DEBUG) {
      emit('debug', msg, args);
    }
  },
};
