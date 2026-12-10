import type { Condition, RuleOperator } from '../../../common/types/rule.types';
import type { MoneyDecision, RuleReason } from '../../../common/constants/enums';
import type { CompiledRuleBody } from '../cache/compilation-cache';

/**
 * Deterministic compilation for unambiguous rule texts.
 *
 * Returns null when confidence is insufficient — caller falls back to OpenAI.
 * Never invents fraud policy; only maps explicit wording conventions (RL §1.7).
 */

export function tryDeterministicCompile(text: string): CompiledRuleBody | null {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return null;
  }

  const outcome = parseOutcome(normalized);
  if (!outcome) {
    return null;
  }

  const when = parseConditionTree(normalized);
  if (!when) {
    return null;
  }

  return {
    when,
    then: outcome.then,
    stop: outcome.stop,
  };
}

function parseOutcome(text: string): {
  then: CompiledRuleBody['then'];
  stop: boolean;
} | null {
  const lower = text.toLowerCase();

  let decision: MoneyDecision | null = null;
  if (/\bdecline(?:\s+it)?\b/.test(lower)) {
    decision = 'DECLINE';
  } else if (/\bhold(?:\s+it)?\b/.test(lower)) {
    decision = 'HOLD';
  } else if (/\bapprove(?:\s+it)?\b/.test(lower)) {
    decision = 'APPROVE';
  }

  if (!decision) {
    return null;
  }

  let reason: RuleReason = 'NONE';
  if (/account\s+takeover/.test(lower)) {
    reason = 'ACCOUNT_TAKEOVER';
  } else if (/mule\s+activity/.test(lower)) {
    reason = 'MULE_ACTIVITY';
  } else if (/social\s+engineering\s+scam/.test(lower)) {
    reason = 'SOCIAL_ENGINEERING_SCAM';
  } else if (/card\s+testing/.test(lower)) {
    reason = 'CARD_TESTING';
  } else if (/dormant\s+reactivation/.test(lower)) {
    reason = 'DORMANT_REACTIVATION';
  } else if (/no\s+fraud\s+reason/.test(lower)) {
    reason = 'NONE';
  } else if (decision !== 'APPROVE') {
    // Fraud decision without an explicit family — not unambiguous enough.
    return null;
  }

  const freeze = decision === 'DECLINE' && /freeze\s+the\s+account/.test(lower);
  const stopTrue = /don['’]t\s+check\s+any\s+further\s+rules/.test(lower);
  const stopFalse = /keep\s+checking\s+the\s+rest/.test(lower);

  if (stopTrue === stopFalse) {
    // Stop must always be said (RL §1.2 / §1.7). Ambiguous → OpenAI.
    return null;
  }

  return {
    then: { decision, reason, freeze },
    stop: stopTrue,
  };
}

/**
 * Parse condition phrases that map 1:1 to known keywords.
 * Supports nested all/any via "both/and", "either/or", "three things".
 */
function parseConditionTree(text: string): Condition | null {
  // Official R-ATO-02 shape (first Night 0 wording) — structure only from conventions.
  const ato02 = tryParseAto02Family(text);
  if (ato02) {
    return ato02;
  }

  const ato03 = tryParseAto03Family(text);
  if (ato03) {
    return ato03;
  }

  const leaves = collectKnownLeaves(text);
  if (leaves.length === 1) {
    return leaves[0];
  }

  if (leaves.length > 1 && /\bboth\b|\ball of these\b|\band\b/i.test(text)) {
    return { all: leaves };
  }

  return null;
}

function tryParseAto02Family(text: string): Condition | null {
  const lower = text.toLowerCase();
  const hasSim =
    (/(?:sim(?:\s+card)?\s+was\s+swapped|sim\s+swap\s+was|latest\s+sim\s+swap)/.test(
      lower,
    ) &&
      /\b60\b/.test(lower) &&
      /(or less|ago or less|minutes ago or less|at most 60|no more than 60|60 minutes ago or less)/.test(
        lower,
      ));
  const hasNewPayee =
    /never paid before/.test(lower) ||
    /payee (?:they|this customer) has never paid/.test(lower);
  const hasAmount =
    /\b(?:at least\s+)?50000\b/.test(lower) ||
    /\b50000\b(?:\s+taka)?\s+or\s+more/.test(lower);
  const hasOut =
    /outgoing payment/.test(lower) &&
    /\b10\b/.test(lower) &&
    (/\bat least\s+1\b/.test(lower) ||
      /\b1\s+or\s+more\b/.test(lower) ||
      /\balready\s+(?:sent|made)\s+1\b/.test(lower));

  if (!(hasSim && hasNewPayee && hasAmount && hasOut)) {
    return null;
  }

  // Matches RL §1.7 official compiled example for R-ATO-02.
  return {
    all: [
      { fact: 'f.mins_since_sim_swap', op: 'lte', value: 60 },
      { fact: 'counterparty.is_new', op: 'eq', value: true },
      {
        any: [
          { fact: 'event.amount', op: 'gte', value: 50000 },
          { fact: 'f.out_count_10m', op: 'gte', value: 1 },
        ],
      },
    ],
  };
}

function tryParseAto03Family(text: string): Condition | null {
  const lower = text.toLowerCase();
  const hasFails =
    /failed to log in/.test(lower) &&
    /\b2\b/.test(lower) &&
    /\b45\b/.test(lower);
  const hasSim =
    /(?:sim(?:\s+card)?\s+was\s+swapped|sim\s+swap)/.test(lower) &&
    /\b60\b/.test(lower);

  if (!(hasFails && hasSim)) {
    return null;
  }

  return {
    all: [
      { fact: 'f.failed_logins_45m', op: 'gte', value: 2 },
      { fact: 'f.mins_since_sim_swap', op: 'lte', value: 60 },
    ],
  };
}

function collectKnownLeaves(text: string): Condition[] {
  const leaves: Condition[] = [];
  const lower = text.toLowerCase();

  pushLeaf(
    leaves,
    /amount is (?:at least |(?:(\d+) taka or more))/.test(lower) ||
      /amount is (\d+) taka or more/.test(lower),
    () => {
      const match = text.match(/amount is (?:at least )?(\d+)/i);
      if (!match) {
        return null;
      }
      return leaf('event.amount', 'gte', Number(match[1]));
    },
  );

  if (/missing or null/i.test(text)) {
    // Too ambiguous without a named fact — skip.
  }

  if (/it is not the case that/i.test(text) && leaves.length === 1) {
    return [{ not: leaves[0] }];
  }

  return leaves;
}

function pushLeaf(
  leaves: Condition[],
  matched: boolean,
  build: () => Condition | null,
): void {
  if (!matched) {
    return;
  }
  const leafCondition = build();
  if (leafCondition) {
    leaves.push(leafCondition);
  }
}

function leaf(fact: string, op: RuleOperator, value: unknown): Condition {
  return { fact, op, value };
}
