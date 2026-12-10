import { tryDeterministicCompile } from './deterministic-parser';
import {
  OFFICIAL_EXAMPLE_R_ATO_02,
  OFFICIAL_EXAMPLE_R_ATO_03,
} from '../knowledge/conventions';

describe('deterministic rule parser', () => {
  const night0StartText =
    "If the customer's SIM was swapped 60 minutes ago or less, and it's a transfer to a payee they have never paid before, and on top of both of those either the amount is 50000 Taka or more or the account has already sent 1 or more outgoing payments (transfers, MFS cash-outs, card payments or bill payments) in the 10 minutes before this one, then decline it as an account takeover, freeze the account, and don't check any further rules.";

  const night0UpdateText =
    "Decline it as an account takeover and freeze the account when three things come together: the customer's latest SIM swap was 60 minutes ago or less, it's a transfer to a payee this customer has never paid before, and either the amount is at least 50000 Taka or this account already made at least 1 outgoing payment (a transfer, MFS cash-out, card payment or bill payment) in the 10 minutes before this one. Once that matches, don't check any further rules.";

  const night0HoldText =
    'If the customer has failed to log in 2 or more times in the 45 minutes before this event, and their SIM was swapped 60 minutes ago or less, hold it for the analysts as an account takeover, and keep checking the rest.';

  it('compiles the official R-ATO-02 SESSION_START wording', () => {
    const body = tryDeterministicCompile(night0StartText);
    expect(body).not.toBeNull();
    expect(body?.when).toEqual(OFFICIAL_EXAMPLE_R_ATO_02.when);
    expect(body?.then).toEqual(OFFICIAL_EXAMPLE_R_ATO_02.then);
    expect(body?.stop).toBe(true);
  });

  it('compiles the paraphrased R-ATO-02 RULES_UPDATE wording', () => {
    const body = tryDeterministicCompile(night0UpdateText);
    expect(body).not.toBeNull();
    expect(body?.when).toEqual(OFFICIAL_EXAMPLE_R_ATO_02.when);
    expect(body?.then.decision).toBe('DECLINE');
    expect(body?.then.freeze).toBe(true);
    expect(body?.stop).toBe(true);
  });

  it('compiles the official R-ATO-03 wording', () => {
    const body = tryDeterministicCompile(night0HoldText);
    expect(body).not.toBeNull();
    expect(body?.when).toEqual(OFFICIAL_EXAMPLE_R_ATO_03.when);
    expect(body?.then.decision).toBe('HOLD');
    expect(body?.then.freeze).toBe(false);
    expect(body?.stop).toBe(false);
  });

  it('extracts alternate ATO thresholds from text (no Night 0 hardcoding)', () => {
    const text =
      "If the customer's SIM was swapped 30 minutes ago or less, and it's a transfer to a payee they have never paid before, and either the amount is more than 12000 Taka or the account has already sent 2 or more outgoing payments in the 15 minutes before this one, then decline it as mule activity, freeze the account, and don't check any further rules.";
    const body = tryDeterministicCompile(text);
    expect(body).not.toBeNull();
    expect(body?.when).toEqual({
      all: [
        { fact: 'f.mins_since_sim_swap', op: 'lte', value: 30 },
        { fact: 'counterparty.is_new', op: 'eq', value: true },
        {
          any: [
            { fact: 'event.amount', op: 'gt', value: 12000 },
            { fact: 'f.out_count_15m', op: 'gte', value: 2 },
          ],
        },
      ],
    });
    expect(body?.then).toEqual({
      decision: 'DECLINE',
      reason: 'MULE_ACTIVITY',
      freeze: true,
    });
  });

  it('distinguishes more-than (gt) from at-least (gte) on amount', () => {
    const gt = tryDeterministicCompile(
      'If the amount is more than 1750 Taka, decline it as mule activity, and keep checking the rest.',
    );
    expect(gt?.when).toEqual({
      fact: 'event.amount',
      op: 'gt',
      value: 1750,
    });

    const gte = tryDeterministicCompile(
      'If the amount is at least 900 Taka, hold it for the analysts as card testing, and keep checking the rest.',
    );
    expect(gte?.when).toEqual({
      fact: 'event.amount',
      op: 'gte',
      value: 900,
    });
  });

  it('compiles is_missing on a named fact and quoted contains_any', () => {
    const missing = tryDeterministicCompile(
      'If f.mins_since_sim_swap is missing or null, hold it for the analysts as dormant reactivation, and keep checking the rest.',
    );
    expect(missing?.when).toEqual({
      fact: 'f.mins_since_sim_swap',
      op: 'is_missing',
      value: null,
    });

    const contains = tryDeterministicCompile(
      'If the last outgoing memo contains any of "urgent" "gift", decline it as a social engineering scam, and keep checking the rest.',
    );
    expect(contains?.when).toEqual({
      fact: 'f.last_out_memo',
      op: 'contains_any',
      value: ['urgent', 'gift'],
    });
  });

  it('compiles nested all of amount and new payee', () => {
    const body = tryDeterministicCompile(
      'If both the amount is at least 5000 Taka and it is a transfer to a payee they have never paid before, hold it for the analysts as mule activity, and keep checking the rest.',
    );
    expect(body?.when).toEqual({
      all: [
        { fact: 'event.amount', op: 'gte', value: 5000 },
        { fact: 'counterparty.is_new', op: 'eq', value: true },
      ],
    });
  });

  it('returns null for ambiguous text without stop wording', () => {
    expect(
      tryDeterministicCompile(
        'Decline it as an account takeover and freeze the account.',
      ),
    ).toBeNull();
  });

  it('returns null rather than partial when conjunction hints exceed parsed leaves', () => {
    expect(
      tryDeterministicCompile(
        'If the amount is at least 100 Taka and the risk score is high, decline it as mule activity, and keep checking the rest.',
      ),
    ).toBeNull();
  });
});
