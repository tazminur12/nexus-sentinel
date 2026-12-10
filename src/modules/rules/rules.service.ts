import { Injectable } from '@nestjs/common';

import type { RulesServiceContract } from '../../common/contracts';
import type {
  CompiledRuleset,
  FactMap,
  FactValue,
  MatchedRuleDetail,
  RuleResult,
} from '../../common/types/rule.types';
import { evaluateCondition } from './condition-evaluator';
import { aggregateMatchedRules } from './decision-aggregate';
import { collectFactsFromEnabledRules } from './fact-collector';
import { sortRulesForEvaluation } from './rule-order';

/**
 * Deterministic rule engine (Night Watch Rule Language §1.2–§1.4).
 *
 * Side-effect free: no balances, history, or OpenAI. Facts come only from
 * the injected resolver (FeaturesService / Decide wiring in later phases).
 */
@Injectable()
export class RulesService implements RulesServiceContract {
  evaluate(
    compiled: CompiledRuleset,
    factResolver: (fact: string) => FactValue,
  ): RuleResult {
    const requestedFacts = collectFactsFromEnabledRules(compiled.rules);
    const facts = resolveFactMap(requestedFacts, factResolver);

    const resolve = (fact: string): FactValue => {
      if (Object.prototype.hasOwnProperty.call(facts, fact)) {
        return facts[fact];
      }

      // Defensive: leaf not pre-collected (should not happen for enabled rules).
      return factResolver(fact);
    };

    const matched: MatchedRuleDetail[] = [];
    const ordered = sortRulesForEvaluation(compiled.rules);

    for (const rule of ordered) {
      if (!rule.enabled) {
        continue;
      }

      const hits = evaluateCondition(rule.when, resolve);
      if (!hits) {
        continue;
      }

      matched.push({
        id: rule.id,
        decision: rule.then.decision,
        reason: rule.then.reason,
        freeze: rule.then.freeze,
        stop: rule.stop,
      });

      if (rule.stop) {
        break;
      }
    }

    if (matched.length === 0) {
      return {
        decision: compiled.default.decision,
        reason_codes: [compiled.default.reason],
        matched_rules: [],
        matched: [],
        freeze: false,
        facts,
      };
    }

    const aggregated = aggregateMatchedRules(matched);

    return {
      decision: aggregated.decision,
      reason_codes: aggregated.reason_codes,
      matched_rules: aggregated.matched_rules,
      matched,
      freeze: aggregated.freeze,
      facts,
    };
  }
}

function resolveFactMap(
  requestedFacts: readonly string[],
  factResolver: (fact: string) => FactValue,
): FactMap {
  const facts: FactMap = {};

  for (const fact of requestedFacts) {
    const value = factResolver(fact);
    facts[fact] = value === undefined ? null : value;
  }

  return facts;
}
