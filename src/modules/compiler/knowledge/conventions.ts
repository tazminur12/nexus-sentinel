/**
 * Desk wording conventions (Rule Language §1.7) and outcome words (§2).
 * Embedded in the compiler prompt; not executed as code against events.
 */

export const WORDING_CONVENTIONS = `
Names: never use code names (no fact/feature/field/event-type keywords, no rule ids).
Everything is named by meaning so exactly one keyword fits.
Outgoing payments always name the four kinds: transfers, MFS cash-outs, card payments, bill payments.

Numbers: digits exactly as in the rule (50000, 60). Never spelled out, rounded, abbreviated, or with separators.
"Taka" or "minutes" may follow.

Open text values (memo, names, places, categories, methods): in double quotes, exact case/spacing/Bangla.

Published enums (rails, segments, age bands, entry modes, verdicts): plain words that fit exactly one value
(e.g. "sent by RTGS", "elderly customers", "aged 60 or more" for "60+").

Types: booleans true/false; null is null. When a value's type differs from the fact, name the type
("the number 1", "the string \\"7000\\"").

Boundaries:
- gte: "X or more", "at least X"
- lte: "X or less", "no more than X"
- gt: "more than X"
- lt: "less than X"
Never: over/under/above/below/up to/within/between/around/about.

Not and missing:
- neq: "is not equal to", "is something other than"
- not: "it is not the case that …" once over the whole group
- is_missing: "is missing or null"
Never use "unless".

Lists:
- in: "is one of"
- not_in: "is none of" (also for a list of one)
- contains_any: "contains any of these, ignoring case: …"
Empty list/group said explicitly with its truth value.

Grouping: never bare "A and B or C". Use nested all/any: "both … and …", "either … or …",
"all of these: …", "any one of these: …".

Nothing extra: every part of the condition is said, and nothing else.

Outcomes (always complete, once):
- Decision: "approve it" | "hold it (for the analysts)" | "decline it"
- Reason: "as an account takeover" | "as mule activity" | "as a social engineering scam" |
  "as card testing" | "as a dormant reactivation" | "with no fraud reason" (NONE)
- Freeze true: "and freeze the account" (DECLINE only; omitted means false)
- Stop true: "and don't check any further rules"
- Stop false: "and keep checking the rest" (always said)

Never use stop/block/reject/flag/allow as outcome words.
`.trim();

export const OUTCOME_WORD_MAP = {
  APPROVE: 'approve',
  HOLD: 'hold',
  DECLINE: 'decline',
  ACCOUNT_TAKEOVER: 'account takeover',
  MULE_ACTIVITY: 'mule activity',
  SOCIAL_ENGINEERING_SCAM: 'social engineering scam',
  CARD_TESTING: 'card testing',
  DORMANT_REACTIVATION: 'dormant reactivation',
  NONE: 'no fraud reason',
  freeze: 'freeze the account',
  stop: "don't check any further rules",
  continue: 'keep checking the rest',
} as const;

/** Official Night 0 / RL §1.7 compiled examples (for tests & prompt few-shot). */
export const OFFICIAL_EXAMPLE_R_ATO_02 = {
  id: 'R-ATO-02',
  when: {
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
  },
  then: {
    decision: 'DECLINE' as const,
    reason: 'ACCOUNT_TAKEOVER' as const,
    freeze: true,
  },
  stop: true,
};

export const OFFICIAL_EXAMPLE_R_ATO_03 = {
  id: 'R-ATO-03',
  when: {
    all: [
      { fact: 'f.failed_logins_45m', op: 'gte', value: 2 },
      { fact: 'f.mins_since_sim_swap', op: 'lte', value: 60 },
    ],
  },
  then: {
    decision: 'HOLD' as const,
    reason: 'ACCOUNT_TAKEOVER' as const,
    freeze: false,
  },
  stop: false,
};
