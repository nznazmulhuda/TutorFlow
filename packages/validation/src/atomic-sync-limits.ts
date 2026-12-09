// Keep dependency graphs and audited corrections in one transaction.
export const atomicPushRows = 750;
export const atomicPushBytes = 4 * 1024 * 1024;

// React Native does not consistently provide a global TextEncoder.
export function utf8ByteLength(text: string) {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0)!;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
}

export function exceedsAtomicPushRows(changes: unknown) {
  if (!changes || typeof changes !== 'object') return false;
  let count = 0;
  for (const table of Object.values(changes)) {
    if (!table || typeof table !== 'object') continue;
    for (const kind of ['created', 'updated', 'deleted'] as const) {
      const rows: unknown = (table as Record<string, unknown>)[kind];
      if (Array.isArray(rows)) count += rows.length;
    }
    if (count > atomicPushRows) return true;
  }
  return false;
}
