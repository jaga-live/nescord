import type { CacheStore } from '../cache/store';
import type { LeafCooldown } from './registry';

export interface CooldownUser {
  /** Empty in DMs. */
  guildId: string;
  channelId: string;
  userId: string;
}

interface Window {
  count: number;
  until: number;
}

/**
 * Counts command uses in the store. With a shared store (Redis, MongoDB)
 * every replica sees the same count. A use must fit every window; one that
 * doesn't is not counted in any of them.
 */
export class Cooldowns {
  constructor(
    private readonly store: CacheStore,
    private readonly now: () => number = Date.now,
  ) {}

  /** Counts this use; returns the ms to wait when a window is full, else 0. */
  async use(
    windows: readonly LeafCooldown[],
    who: CooldownUser,
  ): Promise<number> {
    const keys = windows.map((w) => keyFor(w, who));

    return this.store.increment
      ? this.atomic(windows, keys)
      : this.readThenWrite(windows, keys);
  }

  private async atomic(
    windows: readonly LeafCooldown[],
    keys: string[],
  ): Promise<number> {
    const increment = this.store.increment!.bind(this.store);
    const states = await Promise.all(
      windows.map((w, i) => increment(keys[i], Math.ceil(w.seconds * 1000))),
    );
    const waits = states.map((state, i) =>
      state.count > windows[i].uses ? Math.max(state.ttl, 1) : 0,
    );
    const wait = Math.max(0, ...waits);

    if (wait > 0) {
      // Give back the use the open windows counted. A full window keeps its
      // count: it is over the limit either way and expires on schedule.
      await Promise.all(
        windows.map((w, i) =>
          waits[i] === 0
            ? increment(keys[i], Math.ceil(w.seconds * 1000), -1)
            : undefined,
        ),
      );
    }

    return wait;
  }

  private async readThenWrite(
    windows: readonly LeafCooldown[],
    keys: string[],
  ): Promise<number> {
    const now = this.now();
    const found = await this.store.getMany<Window>(keys);
    const current = windows.map((w, i) => {
      const window = found.get(keys[i]);

      return window && window.until > now
        ? window
        : { count: 0, until: now + w.seconds * 1000 };
    });
    const wait = Math.max(
      0,
      ...current.map((window, i) =>
        window.count >= windows[i].uses ? window.until - now : 0,
      ),
    );

    if (wait > 0) {
      return wait;
    }

    await Promise.all(
      current.map((window, i) =>
        this.store.set(
          keys[i],
          { count: window.count + 1, until: window.until },
          { ttl: Math.max(1, window.until - now) },
        ),
      ),
    );

    return 0;
  }
}

function keyFor(window: LeafCooldown, who: CooldownUser): string {
  const parts = window.per.map((scope) => {
    switch (scope) {
      case 'guild':
        return `g${who.guildId || `dm${who.channelId}`}`;
      case 'channel':
        return `c${who.channelId}`;
      default:
        return `u${who.userId}`;
    }
  });

  return `${window.key}:${parts.join(':') || '*'}`;
}
