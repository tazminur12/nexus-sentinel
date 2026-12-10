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

  it('returns null for ambiguous text without stop wording', () => {
    expect(
      tryDeterministicCompile('Decline it as an account takeover and freeze the account.'),
    ).toBeNull();
  });
});
