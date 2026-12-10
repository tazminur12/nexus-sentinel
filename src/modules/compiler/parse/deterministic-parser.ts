import type { Condition, RuleOperator } from '../../../common/types/rule.types';
import type { MoneyDecision, RuleReason } from '../../../common/constants/enums';
import type { CompiledRuleBody } from '../cache/compilation-cache';

/**
 * Deterministic compilation for unambiguous rule texts (RL §1.7).
 *
 * Returns null when confidence is insufficient — caller falls back to OpenAI.
 * Never invents fraud policy; never partially keeps a condition while dropping
 * unsupported clauses (ambiguous → null).
 *
 * ATO-shaped rules extract numeric thresholds from the text rather than
 * hardcoding Night 0 constants.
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
    return null;
  }

  const freeze = decision === 'DECLINE' && /freeze\s+the\s+account/.test(lower);
  const stopTrue = /don['’]t\s+check\s+any\s+further\s+rules/.test(lower);
  const stopFalse = /keep\s+checking\s+the\s+rest/.test(lower);

  if (stopTrue === stopFalse) {
    return null;
  }

  return {
    then: { decision, reason, freeze },
    stop: stopTrue,
  };
}

function parseConditionTree(text: string): Condition | null {
  const ato02 = tryParseAto02Family(text);
  if (ato02) {
    return ato02;
  }

  const ato03 = tryParseAto03Family(text);
  if (ato03) {
    return ato03;
  }

  const leaves = collectKnownLeaves(text);
  if (leaves.length === 0) {
    return null;
  }

  if (leaves.length === 1) {
    if (/it is not the case that/i.test(text)) {
      return { not: leaves[0] };
    }
    // Conjunction / "both" without a second parseable leaf → OpenAI (no partials).
    if (hasUnparsedConjunction(text)) {
      return null;
    }
    return leaves[0];
  }

  if (/\beither\b/i.test(text) && /\bor\b/i.test(text)) {
    return { any: leaves };
  }

  if (/\bboth\b|\ball of these\b/i.test(text) || /\band\b/i.test(text)) {
    return { all: leaves };
  }

  return null;
}

/**
 * ATO-02 shape: sim-swap window + new payee + (amount threshold OR recent outs).
 * Thresholds are read from the English, not fixed to Night 0 constants.
 */
function tryParseAto02Family(text: string): Condition | null {
  const lower = text.toLowerCase();
  const hasSim =
    /(?:sim(?:\s+card)?\s+was\s+swapped|sim\s+swap\s+was|latest\s+sim\s+swap)/.test(
      lower,
    );
  const hasNewPayee =
    /never paid before/.test(lower) ||
    /payee (?:they|this customer) has never paid/.test(lower);
  const hasOutPhrase = /outgoing payment/.test(lower);

  if (!(hasSim && hasNewPayee && hasOutPhrase)) {
    return null;
  }

  const simMinutes = extractFirstInt(
    lower,
    /(?:sim[^\d]{0,40}?|swap[^\d]{0,40}?)(\d+)\s*minutes?(?:\s+ago)?(?:\s+or\s+less)?|(?:at\s+most|no\s+more\s+than)\s+(\d+)\s*minutes?/,
  );
  const amount = extractAmountThreshold(lower);
  const outWindow = extractFirstInt(
    lower,
    /in\s+the\s+(\d+)\s+minutes?\s+before/,
  );
  // Prefer counts tied to "outgoing" so amount thresholds are not mistaken.
  const outCount = extractFirstInt(
    lower,
    /(\d+)\s+or\s+more\s+outgoing|already\s+(?:sent|made)\s+(?:at\s+least\s+)?(\d+)\s+outgoing|at\s+least\s+(\d+)\s+outgoing/,
  );

  if (
    simMinutes === null ||
    amount === null ||
    outWindow === null ||
    outCount === null
  ) {
    return null;
  }

  if (![10, 15, 20, 25, 30].includes(outWindow)) {
    // Only official out_count_{N}m windows — otherwise OpenAI.
    return null;
  }

  return {
    all: [
      { fact: 'f.mins_since_sim_swap', op: 'lte', value: simMinutes },
      { fact: 'counterparty.is_new', op: 'eq', value: true },
      {
        any: [
          { fact: 'event.amount', op: amount.op, value: amount.value },
          {
            fact: `f.out_count_${outWindow}m`,
            op: 'gte',
            value: outCount,
          },
        ],
      },
    ],
  };
}

function tryParseAto03Family(text: string): Condition | null {
  const normalized = text.toLowerCase();
  if (!/failed to log in/.test(normalized)) {
    return null;
  }
  if (!/(?:sim(?:\s+card)?\s+was\s+swapped|sim\s+swap)/.test(normalized)) {
    return null;
  }

  const failCount = extractFirstInt(
    normalized,
    /failed to log in\s+(\d+)\s+or\s+more|failed to log in\s+(\d+)\s+times/,
  );
  const failWindow = extractFirstInt(
    normalized,
    /in the\s+(\d+)\s+minutes?\s+before/,
  );
  const simMinutes = extractFirstInt(
    normalized,
    /(?:sim[^\d]{0,40}?|swap[^\d]{0,40}?)(\d+)\s*minutes?(?:\s+ago)?(?:\s+or\s+less)?|(?:at\s+most|no\s+more\s+than)\s+(\d+)\s*minutes?/,
  );

  if (failCount === null || failWindow === null || simMinutes === null) {
    return null;
  }

  if (![20, 30, 45, 60].includes(failWindow)) {
    return null;
  }

  return {
    all: [
      {
        fact: `f.failed_logins_${failWindow}m`,
        op: 'gte',
        value: failCount,
      },
      { fact: 'f.mins_since_sim_swap', op: 'lte', value: simMinutes },
    ],
  };
}

function collectKnownLeaves(text: string): Condition[] {
  const leaves: Condition[] = [];

  // Inclusive / exclusive amount comparisons (RL §1.7).
  pushLeaf(leaves, true, () => {
    const moreThan = text.match(
      /amount is more than (\d+)(?:\s*taka)?/i,
    );
    if (moreThan) {
      return leaf('event.amount', 'gt', Number(moreThan[1]));
    }
    const lessThan = text.match(
      /amount is less than (\d+)(?:\s*taka)?/i,
    );
    if (lessThan) {
      return leaf('event.amount', 'lt', Number(lessThan[1]));
    }
    const atLeast = text.match(
      /amount is at least (\d+)(?:\s*taka)?/i,
    );
    if (atLeast) {
      return leaf('event.amount', 'gte', Number(atLeast[1]));
    }
    const orMore = text.match(
      /amount is (\d+)(?:\s*taka)?\s+or more/i,
    );
    if (orMore) {
      return leaf('event.amount', 'gte', Number(orMore[1]));
    }
    const noMore = text.match(
      /amount is (?:no more than|at most) (\d+)(?:\s*taka)?/i,
    );
    if (noMore) {
      return leaf('event.amount', 'lte', Number(noMore[1]));
    }
    const orLess = text.match(
      /amount is (\d+)(?:\s*taka)?\s+or less/i,
    );
    if (orLess) {
      return leaf('event.amount', 'lte', Number(orLess[1]));
    }
    return null;
  });

  // Explicit keyword is_missing (including dotted f.* / counterparty.*).
  pushLeaf(leaves, /missing or null/i.test(text), () => {
    const named = text.match(
      /\b((?:f\.|counterparty\.|account\.|txn\.|event\.)[a-z0-9_.]+)\s+is\s+missing or null/i,
    );
    if (!named) {
      return null;
    }
    return leaf(named[1], 'is_missing', null);
  });

  // counterparty.is_new equality.
  pushLeaf(
    leaves,
    /never paid before|payee (?:they|this customer) has never paid/i.test(
      text,
    ),
    () => leaf('counterparty.is_new', 'eq', true),
  );

  // Quoted contains_any on last outgoing memo / last memo.
  pushLeaf(leaves, /contains any of/i.test(text), () => {
    const quotes = [...text.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
    if (quotes.length === 0) {
      return null;
    }
    const fact = /last outgoing memo/i.test(text)
      ? 'f.last_out_memo'
      : /last memo/i.test(text)
        ? 'f.last_memo'
        : null;
    if (!fact) {
      return null;
    }
    return leaf(fact, 'contains_any', quotes);
  });

  return leaves;
}

function extractAmountThreshold(
  lower: string,
): { op: RuleOperator; value: number } | null {
  const moreThan = lower.match(/amount is more than (\d+)/);
  if (moreThan) {
    return { op: 'gt', value: Number(moreThan[1]) };
  }
  const atLeast = lower.match(/amount is at least (\d+)/);
  if (atLeast) {
    return { op: 'gte', value: Number(atLeast[1]) };
  }
  const orMore = lower.match(/amount is (\d+)(?:\s*taka)?\s+or more/);
  if (orMore) {
    return { op: 'gte', value: Number(orMore[1]) };
  }
  return null;
}

function extractFirstInt(text: string, pattern: RegExp): number | null {
  const match = text.match(pattern);
  if (!match) {
    return null;
  }
  for (let index = 1; index < match.length; index += 1) {
    if (match[index] !== undefined) {
      return Number(match[index]);
    }
  }
  return null;
}

/** True when condition text still contains and/both/either after stripping the outcome. */
function hasUnparsedConjunction(text: string): boolean {
  const conditionRegion = text
    .replace(/\b(?:then\s+)?(?:decline|hold|approve)\b[\s\S]*$/i, '')
    .replace(/\b(?:and\s+)?(?:don['’]t check|keep checking)\b[\s\S]*$/i, '');
  return /\b(?:both|all of these|either)\b/i.test(conditionRegion) ||
    /\band\b/i.test(conditionRegion);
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
