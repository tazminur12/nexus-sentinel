/**
 * Stable hashing of an event payload.
 *
 * `409 PAYLOAD_MISMATCH` fires when a seq arrives again with a different
 * payload (§8.4), so the same seq has to be comparable across deliveries. The
 * hash must be stable across processes, so it uses the canonical JSON form
 * (sorted keys) rather than object identity.
 */

import { createHash } from 'node:crypto';

/** Serialises a value with deterministic key ordering. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
    .join(',')}}`;
}

/** A short, stable digest of a payload. */
export function payloadHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}
