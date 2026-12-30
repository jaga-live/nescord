import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isCommand, type Command } from './define';

const EXTENSIONS = new Set(['.js', '.cjs', '.mjs', '.ts', '.cts', '.mts']);

function isSource(file: string): boolean {
  return (
    EXTENSIONS.has(extname(file)) &&
    !/\.d\.[cm]?ts$/.test(file) &&
    !/\.(test|spec)\.[cm]?[jt]s$/.test(file)
  );
}

/**
 * Loads every command in a folder. Each file directly inside it, and each
 * `<folder>/index.*`, must `export default command(...)`. Other files in
 * subfolders are left for their `index` to import. Names starting with `_`
 * or `.` are skipped, so helpers can live next to commands.
 */
export async function loadCommands(dir: string): Promise<Command[]> {
  if (!isAbsolute(dir)) {
    throw new Error(
      `Command path must be absolute, got "${dir}". Use path.join(__dirname, 'commands').`,
    );
  }

  if (!existsSync(dir)) {
    throw new Error(`Command folder "${dir}" does not exist`);
  }

  const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files: string[] = [];

  for (const entry of entries) {
    if (/^[_.]/.test(entry.name)) {
      continue;
    }

    if (entry.isFile() && isSource(entry.name)) {
      files.push(join(dir, entry.name));
    }

    if (entry.isDirectory()) {
      const inner = await readdir(join(dir, entry.name));
      const index = inner.find(
        (f) => f.replace(/\.[^.]+$/, '') === 'index' && isSource(f),
      );

      if (index) {
        files.push(join(dir, entry.name, index));
      }
    }
  }

  const commands: Command[] = [];

  for (const file of files) {
    const loaded = await import(pathToFileURL(file).href);
    // ESM default export, CommonJS module.exports, or TS-compiled `exports.default`.
    const value = [loaded.default?.default, loaded.default].find(isCommand);

    if (!value) {
      throw new Error(
        `${file} must export a command as default (export default command({ ... }))`,
      );
    }

    commands.push(value);
  }

  return commands;
}
