export interface Logger {
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  debug?(message: string, ...args: unknown[]): void;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const PKG = 'nescord';

function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: err.message,
      stack: err.stack,
      ...(err as unknown as Record<string, unknown>),
    };
  }

  return { value: String(err) };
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

  const line = JSON.stringify(entry);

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
