import { Injectable } from '@nestjs/common';

import type { CompiledRuleset } from '../../common/types/rule.types';

/**
 * The rule engine.
 *
 * Evaluates the live ruleset against an event, in priority order, lower
 * priority first and ties broken by id in ascending code-point order
 * (Night Watch Rule Language §1.2). A matching rule with `stop: true` ends
 * the evaluation; a matching rule with `stop: false` keeps going, and every
 * matched rule is reported in `matched_rules`.
 *
 * Phase 01 prepares the seam only — no rule is evaluated yet.
 */
@Injectable()
export class RulesService {
  /**
   * Evaluates a ruleset.
   *
   * Throws until the engine lands in Phase 02.
   */
  evaluate(_ruleset: CompiledRuleset, _event: unknown): never {
    throw new Error('Rule evaluation is not implemented yet (Phase 02).');
  }
}
