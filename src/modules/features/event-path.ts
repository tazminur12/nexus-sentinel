import type { Event } from '../../common/types/event.types';

/**
 * Read a dotted path from an event (e.g. `customer.id`, `counterparty.first_seen`).
 * Absent path → `undefined`. Present null stays `null`.
 */
export function getEventPath(event: Event, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = event;

  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }

    current = (current as Record<string, unknown>)[part];
  }

  return current;
}

/** True when the current event has a usable (non-null, non-undefined) key value. */
export function hasPresentKey(event: Event, keyPath: string): boolean {
  const value = getEventPath(event, keyPath);
  return value !== undefined && value !== null;
}
