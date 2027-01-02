/** A json object of a third-party answer, read field by field. */
export type JsonRecord = Record<string, unknown>;

/** The value as a json object, undefined for anything else (arrays included). */
export function asRecord(value: unknown): JsonRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as JsonRecord) : undefined;
}

/** The value as an array, `[]` for anything else. */
export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A trimmed non-empty string, undefined otherwise. */
export function trimmedString(value: unknown): string | undefined {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed || undefined;
}

/** A finite number, undefined otherwise. */
export function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** The first object stored under `key` anywhere in the tree, depth first. */
export function findFirst(value: unknown, key: string): JsonRecord | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findFirst(item, key);
      if (found) return found;
    }
    return undefined;
  }
  const record = asRecord(value);
  if (!record) return undefined;
  const direct = asRecord(record[key]);
  if (direct) return direct;
  for (const child of Object.values(record)) {
    const found = findFirst(child, key);
    if (found) return found;
  }
  return undefined;
}

/** Visits every object in the tree; `visit` answering true stops the descent into that object. */
export function walkRecords(value: unknown, visit: (record: JsonRecord) => boolean): void {
  if (Array.isArray(value)) {
    value.forEach((item) => walkRecords(item, visit));
    return;
  }
  const record = asRecord(value);
  if (!record || visit(record)) return;
  for (const child of Object.values(record)) walkRecords(child, visit);
}

/** `{ key: value }` when value is defined, `{}` otherwise: optional fields stay absent, never null. */
export function opt<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, V>);
}
