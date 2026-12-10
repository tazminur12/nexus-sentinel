import {
  elapsedWholeMinutes,
  isInInclusiveWindow,
  parseTimestamp,
} from '../../../common/utils/time';
import type { Event } from '../../../common/types/event.types';
import type { FactValue } from '../../../common/types/rule.types';
import { getEventPath, hasPresentKey } from '../event-path';
import type { FeatureDefinition } from '../registry/types';

/**
 * Compute one historical feature for the current event (RL §1.6).
 */
export function computeFeature(
  definition: FeatureDefinition,
  current: Event,
  history: readonly Event[],
): FactValue {
  if (!hasPresentKey(current, definition.key)) {
    return null;
  }

  const currentKey = getEventPath(current, definition.key);
  const currentEpoch = parseTimestamp(current.ts);
  if (currentEpoch === null) {
    return null;
  }

  const candidates: Event[] = [];

  for (const past of history) {
    if (!eventQualifies(definition, past, current, currentKey, currentEpoch, false)) {
      continue;
    }
    candidates.push(past);
  }

  if (definition.includeCurrent) {
    if (
      eventQualifies(
        definition,
        current,
        current,
        currentKey,
        currentEpoch,
        true,
      )
    ) {
      candidates.push(current);
    }
  }

  return aggregate(definition, candidates, currentEpoch);
}

function eventQualifies(
  definition: FeatureDefinition,
  candidate: Event,
  current: Event,
  currentKey: unknown,
  currentEpoch: number,
  isCurrent: boolean,
): boolean {
  if (!(definition.eventTypes as readonly string[]).includes(candidate.type)) {
    return false;
  }

  const candidateKey = getEventPath(candidate, definition.key);
  if (candidateKey === undefined || candidateKey === null) {
    // Missing historical keys never match (RL §1.6).
    return false;
  }

  if (candidateKey !== currentKey) {
    return false;
  }

  if (definition.windowMinutes !== null) {
    const candidateEpoch = parseTimestamp(candidate.ts);
    if (candidateEpoch === null) {
      return false;
    }

    if (
      !isInInclusiveWindow(
        candidateEpoch,
        currentEpoch,
        definition.windowMinutes,
      )
    ) {
      return false;
    }
  } else if (!isCurrent) {
    // All-earlier features: history only (already excluding current by caller).
  }

  if (definition.filter && !definition.filter(candidate, current)) {
    return false;
  }

  return true;
}

function aggregate(
  definition: FeatureDefinition,
  candidates: readonly Event[],
  currentEpoch: number,
): FactValue {
  switch (definition.aggregation) {
    case 'count':
      return candidates.length === 0 && definition.empty === 'missing'
        ? null
        : candidates.length;
    case 'sum_amount': {
      let sum = 0;
      let saw = false;
      for (const event of candidates) {
        const amount = getEventPath(event, 'amount');
        if (typeof amount === 'number') {
          sum += amount;
          saw = true;
        }
      }
      if (!saw && candidates.length === 0) {
        return definition.empty === 'missing' ? null : 0;
      }
      return sum;
    }
    case 'max_amount': {
      let max: number | null = null;
      for (const event of candidates) {
        const amount = getEventPath(event, 'amount');
        if (typeof amount === 'number') {
          max = max === null ? amount : Math.max(max, amount);
        }
      }
      return max === null ? null : max;
    }
    case 'distinct': {
      if (!definition.valuePath) {
        return definition.empty === 'missing' ? null : 0;
      }
      const seen = new Set<string>();
      for (const event of candidates) {
        const value = getEventPath(event, definition.valuePath);
        if (value === undefined || value === null) {
          continue;
        }
        seen.add(stableDistinctKey(value));
      }
      return seen.size;
    }
    case 'latest': {
      if (candidates.length === 0 || !definition.valuePath) {
        return null;
      }
      // Latest by seq among eligible earlier (and optional current).
      let latest: Event | null = null;
      for (const event of candidates) {
        if (!latest || event.seq > latest.seq) {
          latest = event;
        }
      }
      if (!latest) {
        return null;
      }
      const value = getEventPath(latest, definition.valuePath);
      // Missing value on the latest event → missing; do not fall back.
      if (value === undefined || value === null) {
        return null;
      }
      if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean'
      ) {
        return value;
      }
      return null;
    }
    case 'mins_since': {
      if (candidates.length === 0) {
        return null;
      }
      let latest: Event | null = null;
      for (const event of candidates) {
        if (!latest || event.seq > latest.seq) {
          latest = event;
        }
      }
      if (!latest) {
        return null;
      }
      const pastEpoch = parseTimestamp(latest.ts);
      if (pastEpoch === null) {
        return null;
      }
      return elapsedWholeMinutes(pastEpoch, currentEpoch);
    }
    default:
      return null;
  }
}

/** Strict typed distinct: different JSON types never collide. */
function stableDistinctKey(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return `string:${value}`;
  }
  if (typeof value === 'number') {
    return `number:${value}`;
  }
  if (typeof value === 'boolean') {
    return `boolean:${value}`;
  }
  return `other:${JSON.stringify(value)}`;
}
