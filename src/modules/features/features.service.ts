import { Injectable } from '@nestjs/common';

import type { FeaturesServiceContract } from '../../common/contracts';
import type { Event } from '../../common/types/event.types';
import type { FactMap } from '../../common/types/rule.types';
import type { SessionSnapshot } from '../../common/types/session.types';

/**
 * Feature / built-in fact resolution (Rule Language §1.5–§1.6, §2).
 *
 * Read-only against the session snapshot. Unknown keywords resolve to null.
 */
@Injectable()
export class FeaturesService implements FeaturesServiceContract {
  resolve(
    _event: Event,
    _snapshot: SessionSnapshot,
    _requestedFacts: readonly string[],
  ): FactMap {
    throw new Error('Feature resolution is not implemented yet (Phase 06).');
  }
}
