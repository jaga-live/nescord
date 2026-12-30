/** A duration in milliseconds, or a string such as `'500ms'`, `'30s'`, `'10m'`, `'12h'`, `'30d'`. */
export type Duration = number | string;

const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};
const DURATION_PATTERN = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/;

/**
 * Converts a {@link Duration} to whole milliseconds.
 * Numbers are taken as milliseconds. Throws on negative, non-finite or unparsable input.
 */
export function parseDuration(value: Duration): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`Invalid duration: ${value}`);
    }

    return Math.round(value);
  }

  const match = DURATION_PATTERN.exec(value.trim());

  if (!match) {
    throw new RangeError(
      `Invalid duration "${value}". Use a number of ms or a string like '30s', '10m', '12h', '30d'.`,
    );
  }

  return Math.round(Number(match[1]) * UNIT_MS[match[2]]);
}
