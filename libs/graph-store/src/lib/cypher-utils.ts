/**
 * Apache AGE's node driver support for parameterized Cypher is limited, so
 * values are inlined as escaped Cypher literals instead. Only string escaping
 * matters here (numbers/booleans are stringified safely by JS); every string
 * goes through `cypherString`, so nothing from a property map reaches the
 * query unescaped.
 */
export function cypherString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export function cypherList(values: string[]): string {
  return `[${values.map(cypherString).join(', ')}]`;
}

export function cypherValue(value: unknown): string {
  if (value === undefined || value === null) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return cypherString(value);
  return cypherString(JSON.stringify(value));
}

export function cypherMap(obj: Record<string, unknown>): string {
  const parts = Object.entries(obj)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${cypherValue(v)}`);
  return `{${parts.join(', ')}}`;
}

/**
 * Inverse of `cypherValue`'s object branch: nested values (an edge's `asset`,
 * say) go into agtype as JSON text, and without decoding them on the way out
 * every consumer silently sees a string where the canonical model promises an
 * object - `asset.symbol` reads as undefined rather than failing loudly.
 *
 * Only strings that open with `{` or `[` are attempted, so the ordinary
 * property strings in this graph (0x-prefixed hashes and addresses, ISO
 * timestamps, CAIP-2 ids) are never touched.
 */
export function reviveProperties(
  properties: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const revived: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties ?? {})) {
    if (typeof value !== 'string' || (value[0] !== '{' && value[0] !== '[')) {
      revived[key] = value;
      continue;
    }
    try {
      revived[key] = JSON.parse(value);
    } catch {
      revived[key] = value;
    }
  }
  return revived;
}

/** Strips AGE's `::vertex` / `::edge` / `::agtype` type suffix and parses
 * the remaining JSON - agtype's on-the-wire text representation. */
export function parseAgtype<T = unknown>(raw: string): T {
  const suffixIndex = raw.lastIndexOf('::');
  const jsonPart = suffixIndex === -1 ? raw : raw.slice(0, suffixIndex);
  return JSON.parse(jsonPart) as T;
}

export interface AgeVertex {
  id: number;
  label: string;
  properties: Record<string, unknown>;
}

export interface AgeEdge {
  id: number;
  label: string;
  start_id: number;
  end_id: number;
  properties: Record<string, unknown>;
}
