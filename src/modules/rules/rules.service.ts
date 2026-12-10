import { Injectable } from '@nestjs/common';

import type { RulesServiceContract } from '../../common/contracts';
import type {
  CompiledRuleset,
  FactValue,
  RuleResult,
} from '../../common/types/rule.types';

/**
 * Rule engine (Night Watch Rule Language §1.2–§1.4).
 *
 * Evaluates the live compiled ruleset deterministically. Does not mutate
 * banking state.
 */
@Injectable()
export class RulesService implements RulesServiceContract {
  evaluate(
    _compiled: CompiledRuleset,
    _factResolver: (fact: string) => FactValue,
  ): RuleResult {
    throw new Error('Rule evaluation is not implemented yet (Phase 05).');
  }
}
