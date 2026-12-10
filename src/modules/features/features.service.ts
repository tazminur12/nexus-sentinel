import { Injectable } from '@nestjs/common';

/**
 * Feature computation.
 *
 * Every `f.<name>` keyword of the table (Night Watch Rule Language §2) is
 * computed from the night's history. Two rules shape the whole module:
 *
 * - a feature only sees events that were valid and already processed, in seq
 *   order, whatever decision they got;
 * - a feature is only computed for events that reach the rule engine
 *   (Problem Statement §10.2, step 4).
 *
 * Phase 01 prepares the seam only — no feature is computed yet.
 */
@Injectable()
export class FeaturesService {
  /**
   * Computes the features read by the live ruleset.
   *
   * Throws until the feature layer lands in Phase 02.
   */
  compute(_event: unknown): never {
    throw new Error('Feature computation is not implemented yet (Phase 02).');
  }
}
