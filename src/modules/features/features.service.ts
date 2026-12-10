import { Injectable } from '@nestjs/common';

import type { FeaturesServiceContract } from '../../common/contracts';
import type { Event } from '../../common/types/event.types';
import type { FactMap, FactValue } from '../../common/types/rule.types';
import type { SessionSnapshot } from '../../common/types/session.types';
import { resolveBuiltinFact } from './builtins';
import { computeFeature } from './compute/compute-feature';
import { getEventPath } from './event-path';
import { getFeatureDefinition } from './registry/feature-registry';

/**
 * Feature / built-in fact resolution (Rule Language §1.5–§1.6, §2).
 *
 * Read-only against the session snapshot. Unknown keywords → `null`.
 * Callers (Decide) should only request facts for events that reach the
 * rule engine; this service itself does not mutate banking state.
 */
@Injectable()
export class FeaturesService implements FeaturesServiceContract {
  resolve(
    event: Event,
    snapshot: SessionSnapshot,
    requestedFacts: readonly string[],
  ): FactMap {
    const facts: FactMap = {};

    for (const keyword of requestedFacts) {
      facts[keyword] = this.resolveOne(keyword, event, snapshot);
    }

    return facts;
  }

  private resolveOne(
    keyword: string,
    event: Event,
    snapshot: SessionSnapshot,
  ): FactValue {
    if (keyword.startsWith('event.')) {
      return resolveEventFact(event, keyword.slice('event.'.length));
    }

    const builtin = resolveBuiltinFact(keyword, event, snapshot);
    if (builtin !== undefined) {
      return builtin;
    }

    const definition = getFeatureDefinition(keyword);
    if (definition) {
      return computeFeature(definition, event, snapshot.history);
    }

    // Unknown keyword → missing (RL §1.6 item 5).
    return null;
  }
}

function resolveEventFact(event: Event, path: string): FactValue {
  const value = getEventPath(event, path);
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
