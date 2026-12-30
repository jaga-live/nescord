import type { Logger } from '@nescord/rest';
import type { Bot } from '../bot';
import { normalizeCommand, type CommandRegistry } from './registry';

/** `off`, `global`, or `guild:<id>[,<id>...]` (guild commands update instantly; use them in development). */
export type SyncMode = 'off' | 'global' | `guild:${string}`;

export type SyncTarget =
  | { scope: 'off' }
  | { scope: 'global' }
  | { scope: 'guild'; guildIds: string[] };

export function parseSyncMode(value: string | undefined): SyncTarget {
  const mode = value?.trim() || 'off';

  if (mode === 'off' || mode === 'global') {
    return { scope: mode };
  }

  if (mode.startsWith('guild:')) {
    const guildIds = mode
      .slice('guild:'.length)
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    if (guildIds.length && guildIds.every((id) => /^\d{17,20}$/.test(id))) {
      return { scope: 'guild', guildIds };
    }
  }

  throw new Error(
    `Invalid command sync mode "${mode}". Use off, global or guild:<id>,<id>`,
  );
}

export interface SyncResult {
  target: string;
  changed: boolean;
  added: string[];
  removed: string[];
  updated: string[];
}

/**
 * Makes Discord's slash commands match the registry. Reads the current list
 * first and writes (one bulk overwrite) only when something differs, so
 * running it again, or from a restarted process, changes nothing.
 */
export async function syncCommands(
  bot: Bot,
  registry: CommandRegistry,
  target: SyncTarget,
  logger: Logger,
): Promise<SyncResult[]> {
  if (target.scope === 'off') {
    return [];
  }

  const app = await bot.rest.request<{ id: string }>(
    'GET',
    '/applications/@me',
  );
  const desired = registry.slashCommands();
  const api = bot.rest.applicationCommand;
  const places =
    target.scope === 'global'
      ? [
          {
            target: 'global',
            list: () => api.listGlobal(app.id),
            put: () => api.bulkOverwriteGlobal(app.id, desired),
          },
        ]
      : target.guildIds.map((guildId) => ({
          target: `guild:${guildId}`,
          list: () => api.listGuild(app.id, guildId),
          put: () => api.bulkOverwriteGuild(app.id, guildId, desired),
        }));
  const results: SyncResult[] = [];

  for (const place of places) {
    const current = ((await place.list()) ?? []) as any[];
    const result = diff(place.target, current, desired as any[]);

    if (result.changed) {
      await place.put();
      logger.info('slash commands synced', { ...result });
    } else {
      logger.info('slash commands up to date', { target: place.target });
    }

    results.push(result);
  }

  return results;
}

function diff(target: string, current: any[], desired: any[]): SyncResult {
  const before = new Map(
    current.map((c) => [c.name, JSON.stringify(normalizeCommand(c))]),
  );
  const after = new Map(
    desired.map((c) => [c.name, JSON.stringify(normalizeCommand(c))]),
  );
  const added = [...after.keys()].filter((name) => !before.has(name));
  const removed = [...before.keys()].filter((name) => !after.has(name));
  const updated = [...after.keys()].filter(
    (name) => before.has(name) && before.get(name) !== after.get(name),
  );

  return {
    target,
    changed: Boolean(added.length || removed.length || updated.length),
    added,
    removed,
    updated,
  };
}
