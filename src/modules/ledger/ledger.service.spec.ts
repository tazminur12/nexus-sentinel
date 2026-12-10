import { ApiError } from '../../common/filters/api-exception.filter';
import type { LedgerApplyInput } from '../../common/contracts';
import type { Event, SessionConfig } from '../../common/types/event.types';
import type { SessionState } from '../../common/types/session.types';
import {
  createSessionState,
  toSessionSnapshot,
} from '../../infrastructure/storage/session.store';
import { LedgerService } from './ledger.service';

const customer = (id: string) => ({
  id,
  segment: 'SALARIED' as const,
  age_band: '26-35' as const,
  account_age_days: 1000,
  last_active_days: 1,
  avg_monthly_out: 30_000,
  home_geo: 'Dhaka',
});

function makeState(capacity = 2, balances = [100_000, 50_000]): SessionState {
  const config: SessionConfig = {
    night_start: '2026-12-10T22:30:00+06:00',
    night_end: '2026-12-11T04:00:00+06:00',
    hold_capacity_per_hour: capacity,
    gap_timeout_ms: 1500,
    accounts: [
      { account_id: 'A-1', customer_id: 'C-1', balance: balances[0] },
      { account_id: 'A-2', customer_id: 'C-2', balance: balances[1] },
    ],
    rules: {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [],
    },
  };
  return createSessionState('S-1', config);
}

function transfer(
  seq: number,
  amount: number,
  over: { rail?: 'NPSB' | 'INTERNAL'; to?: string; ts?: string; acct?: string } = {},
): Event {
  return {
    session_id: 'S-1',
    seq,
    type: 'TRANSFER',
    ts: over.ts ?? '2026-12-10T23:20:00+06:00',
    received_at: '2026-12-10T23:20:00+06:00',
    customer: customer('C-1'),
    account_id: over.acct ?? 'A-1',
    amount,
    rail: over.rail ?? 'NPSB',
    device_id: 'D-1',
    geo: 'Dhaka',
    counterparty: {
      account_id: over.to ?? 'X-771',
      bank: 'B',
      name: 'N',
      first_seen: null,
    },
  };
}

function cashout(seq: number, amount: number): Event {
  return {
    session_id: 'S-1',
    seq,
    type: 'MFS_CASHOUT',
    ts: '2026-12-10T23:21:00+06:00',
    received_at: '2026-12-10T23:21:00+06:00',
    customer: customer('C-1'),
    account_id: 'A-1',
    amount,
    agent_id: 'AG-1',
    geo: 'Dhaka',
  };
}

function salary(seq: number, amount: number, acct = 'A-1'): Event {
  return {
    session_id: 'S-1',
    seq,
    type: 'SALARY_CREDIT',
    ts: '2026-12-10T23:00:00+06:00',
    received_at: '2026-12-10T23:00:00+06:00',
    customer: customer('C-1'),
    account_id: acct,
    amount,
    source: 'ACME',
  };
}

function verdict(seq: number, ref: number, v: 'FRAUD' | 'LEGIT'): Event {
  return {
    session_id: 'S-1',
    seq,
    type: 'ANALYST_VERDICT',
    ts: '2026-12-10T23:50:00+06:00',
    received_at: '2026-12-10T23:50:00+06:00',
    ref_seq: ref,
    verdict: v,
  };
}

const approve: LedgerApplyInput = {
  decision: 'APPROVE',
  reason_codes: ['NONE'],
  matched_rules: [],
  freeze: false,
};
const hold: LedgerApplyInput = {
  decision: 'HOLD',
  reason_codes: ['ACCOUNT_TAKEOVER'],
  matched_rules: ['R-ATO-03'],
  freeze: false,
  facts: { 'f.x': 1 },
};
const declineFreeze: LedgerApplyInput = {
  decision: 'DECLINE',
  reason_codes: ['ACCOUNT_TAKEOVER'],
  matched_rules: ['R-ATO-02'],
  freeze: true,
};

describe('LedgerService', () => {
  let ledger: LedgerService;
  let state: SessionState;
  const total = () =>
    [...state.accounts.values()].reduce((s, a) => s + a.balance, 0);

  beforeEach(() => {
    ledger = new LedgerService();
    state = makeState();
  });

  describe('money-in', () => {
    it('credits, approves with NONE and returns balance_after', () => {
      const res = ledger.apply(salary(2, 5_000), approve, state);
      expect(res).toMatchObject({
        decision: 'APPROVE',
        reason_codes: ['NONE'],
        matched_rules: [],
        actions: [],
        balance_after: 105_000,
      });
      expect(res.facts).toBeUndefined();
      expect(typeof res.explanation).toBe('string');
    });

    it('credits REMITTANCE_IN and credits a frozen account', () => {
      state.accounts.get('A-1')!.frozen = true;
      const ev: Event = {
        ...(salary(2, 700) as object),
        type: 'REMITTANCE_IN',
        source_country: 'AE',
      } as unknown as Event;
      const res = ledger.apply(ev, approve, state);
      expect(res.balance_after).toBe(100_700);
      expect(ledger.precheck(ev, toSessionSnapshot(state)).kind).toBe('MONEY_IN');
    });

    it('is exact above 32 bits', () => {
      const big = makeState(1, [5_000_000_000_000, 0]);
      const res = ledger.apply(salary(2, 3_000_000_001), approve, big);
      expect(res.balance_after).toBe(5_003_000_000_001);
    });

    it('rejects an unknown account without mutating', () => {
      expect(() => ledger.apply(salary(2, 5, 'A-9'), approve, state)).toThrow(ApiError);
      expect(total()).toBe(150_000);
    });
  });

  describe('precheck', () => {
    it('classifies event kinds and the early exits in order', () => {
      const snap = () => toSessionSnapshot(state);
      expect(ledger.precheck(verdict(3, 2, 'LEGIT'), snap()).kind).toBe('VERDICT');
      expect(
        ledger.precheck(
          { session_id: 'S-1', seq: 9, type: 'SIM_SWAP', ts: 't', received_at: 't', customer: customer('C-1') } as Event,
          snap(),
        ).kind,
      ).toBe('NON_MONEY');
      expect(ledger.precheck(transfer(2, 100_000), snap()).kind).toBe('EVALUATE');
      expect(ledger.precheck(transfer(2, 100_001), snap()).kind).toBe('INSUFFICIENT_FUNDS');
      state.accounts.get('A-1')!.frozen = true;
      expect(ledger.precheck(transfer(2, 100_001), snap()).kind).toBe('ACCOUNT_FROZEN');
    });

    it('throws UNKNOWN_ACCOUNT for unknown source or INTERNAL receiver', () => {
      const snap = toSessionSnapshot(state);
      expect(() => ledger.precheck(transfer(2, 1, { acct: 'A-9' }), snap)).toThrow(ApiError);
      expect(() =>
        ledger.precheck(transfer(2, 1, { rail: 'INTERNAL', to: 'A-9' }), snap),
      ).toThrow(ApiError);
    });
  });

  describe('money-out decisions', () => {
    it('APPROVE debits the sender (non-internal rail)', () => {
      const res = ledger.apply(transfer(2, 10_000), approve, state);
      expect(res.balance_after).toBe(90_000);
      expect(state.accounts.get('A-2')!.balance).toBe(50_000);
      expect(total()).toBe(140_000);
    });

    it('all four money-out types debit on APPROVE', () => {
      ledger.apply(cashout(2, 1_000), approve, state);
      ledger.apply(
        { ...(cashout(3, 2_000) as object), type: 'BILL_PAY', biller_category: 'x' } as unknown as Event,
        approve,
        state,
      );
      ledger.apply(
        { ...(cashout(4, 3_000) as object), type: 'CARD_TXN', card_id: 'K', merchant: { id: 'm', category: 'c', country: 'BD' }, entry_mode: 'POS' } as unknown as Event,
        approve,
        state,
      );
      expect(state.accounts.get('A-1')!.balance).toBe(94_000);
    });

    it('APPROVE of INTERNAL credits the receiver immediately', () => {
      const res = ledger.apply(transfer(2, 10_000, { rail: 'INTERNAL', to: 'A-2' }), approve, state);
      expect(res.balance_after).toBe(90_000);
      expect(state.accounts.get('A-2')!.balance).toBe(60_000);
      expect(total()).toBe(150_000);
    });

    it('DECLINE changes no money and echoes reasons/rules/facts', () => {
      const res = ledger.apply(
        transfer(2, 10_000),
        { decision: 'DECLINE', reason_codes: ['INSUFFICIENT_FUNDS'], matched_rules: [], freeze: false },
        state,
      );
      expect(res.decision).toBe('DECLINE');
      expect(res.balance_after).toBe(100_000);
      expect(res.actions).toEqual([]);
      expect(state.holds.size).toBe(0);
    });

    it('rejects APPROVE above balance or on frozen account (invariant)', () => {
      expect(() => ledger.apply(transfer(2, 100_001), approve, state)).toThrow();
      state.accounts.get('A-1')!.frozen = true;
      expect(() => ledger.apply(transfer(2, 1), approve, state)).toThrow();
    });
  });

  describe('freeze', () => {
    it('DECLINE with freeze emits one FREEZE action and freezes permanently', () => {
      const res = ledger.apply(transfer(2, 10_000), declineFreeze, state);
      expect(res.actions).toEqual([{ type: 'FREEZE', account_id: 'A-1' }]);
      expect(state.accounts.get('A-1')!.frozen).toBe(true);
      expect(res.balance_after).toBe(100_000);
      const snap = toSessionSnapshot(state);
      expect(ledger.precheck(transfer(3, 1), snap).kind).toBe('ACCOUNT_FROZEN');
      // incoming money still credited
      expect(ledger.apply(salary(4, 10), approve, state).balance_after).toBe(100_010);
    });

    it('freeze flag is ignored unless the final decision is DECLINE', () => {
      const res = ledger.apply(transfer(2, 10), { ...approve, freeze: true }, state);
      expect(res.actions).toEqual([]);
      expect(state.accounts.get('A-1')!.frozen).toBe(false);
    });

    it('DECLINE without freeze leaves the account usable', () => {
      ledger.apply(transfer(2, 10), { ...declineFreeze, freeze: false }, state);
      expect(state.accounts.get('A-1')!.frozen).toBe(false);
    });
  });

  describe('holds and capacity', () => {
    it('HOLD reserves, stores the hold, counts capacity, no receiver credit', () => {
      const res = ledger.apply(transfer(2, 10_000, { rail: 'INTERNAL', to: 'A-2' }), hold, state);
      expect(res).toMatchObject({ decision: 'HOLD', reason_codes: ['ACCOUNT_TAKEOVER'], matched_rules: ['R-ATO-03'], balance_after: 90_000 });
      expect(res.facts).toEqual({ 'f.x': 1 });
      expect(state.accounts.get('A-2')!.balance).toBe(50_000);
      expect(state.holds.get(2)).toMatchObject({
        seq: 2, account_id: 'A-1', amount: 10_000, status: 'OPEN',
        hour_bucket: '2026-12-10T23', counterparty_account_id: 'A-2', rail: 'INTERNAL',
      });
      expect(state.hold_counts.get('2026-12-10T23')).toBe(1);
    });

    it('overrides HOLD to APPROVE when capacity is exhausted, keeping matched_rules', () => {
      ledger.apply(transfer(2, 100), hold, state);
      ledger.apply(transfer(3, 100), hold, state);
      const res = ledger.apply(transfer(4, 100), hold, state);
      expect(res).toMatchObject({
        decision: 'APPROVE',
        reason_codes: ['HOLD_CAPACITY_EXCEEDED'],
        matched_rules: ['R-ATO-03'],
        balance_after: 99_700,
      });
      expect(state.holds.has(4)).toBe(false);
      expect(state.hold_counts.get('2026-12-10T23')).toBe(2);
    });

    it('override debits and credits an INTERNAL receiver', () => {
      const s = makeState(0);
      const res = ledger.apply(transfer(2, 1_000, { rail: 'INTERNAL', to: 'A-2' }), hold, s);
      expect(res.decision).toBe('APPROVE');
      expect(s.accounts.get('A-2')!.balance).toBe(51_000);
    });

    it('capacity comes from session config and buckets by Dhaka hour', () => {
      const s = makeState(1);
      ledger.apply(transfer(2, 1, { ts: '2026-12-10T23:59:59+06:00' }), hold, s);
      // next Dhaka hour (00:00 on the 11th) has fresh capacity
      const res = ledger.apply(transfer(3, 1, { ts: '2026-12-11T00:00:00+06:00' }), hold, s);
      expect(res.decision).toBe('HOLD');
      expect(s.hold_counts.get('2026-12-10T23')).toBe(1);
      expect(s.hold_counts.get('2026-12-11T00')).toBe(1);
      // same hour (non-UTC offset input) is exhausted
      const res2 = ledger.apply(transfer(4, 1, { ts: '2026-12-10T18:30:00Z' }), hold, s);
      expect(res2.decision).toBe('APPROVE');
    });

    it('a held amount is unavailable for later spending', () => {
      ledger.apply(transfer(2, 90_000), hold, state);
      expect(ledger.precheck(transfer(3, 10_001), toSessionSnapshot(state)).kind).toBe('INSUFFICIENT_FUNDS');
    });
  });

  describe('analyst verdicts', () => {
    const history = (...events: Event[]) => state.history.push(...events);

    it('LEGIT captures without a second debit and credits an INTERNAL receiver', () => {
      const ev = transfer(2, 10_000, { rail: 'INTERNAL', to: 'A-2' });
      ledger.apply(ev, hold, state);
      history(ev);
      const res = ledger.verdict(verdict(3, 2, 'LEGIT'), state);
      expect(res).toEqual({ decision: 'ACK', reason_codes: ['NONE'], matched_rules: [], actions: [] });
      expect(state.accounts.get('A-1')!.balance).toBe(90_000);
      expect(state.accounts.get('A-2')!.balance).toBe(60_000);
      expect(state.holds.get(2)!.status).toBe('CAPTURED');
      expect(total()).toBe(150_000);
    });

    it('LEGIT on a non-internal hold only captures', () => {
      const ev = transfer(2, 10_000);
      ledger.apply(ev, hold, state);
      history(ev);
      ledger.verdict(verdict(3, 2, 'LEGIT'), state);
      expect(state.accounts.get('A-1')!.balance).toBe(90_000);
      expect(state.accounts.get('A-2')!.balance).toBe(50_000);
    });

    it('FRAUD releases the reservation, never credits the receiver, confirms the payee', () => {
      const ev = transfer(2, 10_000, { rail: 'INTERNAL', to: 'A-2' });
      ledger.apply(ev, hold, state);
      history(ev);
      ledger.verdict(verdict(3, 2, 'FRAUD'), state);
      expect(state.accounts.get('A-1')!.balance).toBe(100_000);
      expect(state.accounts.get('A-2')!.balance).toBe(50_000);
      expect(state.holds.get(2)!.status).toBe('RELEASED');
      expect(state.fraud_payees.has('A-2')).toBe(true);
    });

    it('repeated and conflicting verdicts do not repeat financial effects', () => {
      const ev = transfer(2, 10_000, { rail: 'INTERNAL', to: 'A-2' });
      ledger.apply(ev, hold, state);
      history(ev);
      ledger.verdict(verdict(3, 2, 'LEGIT'), state);
      ledger.verdict(verdict(4, 2, 'LEGIT'), state);
      ledger.verdict(verdict(5, 2, 'FRAUD'), state);
      ledger.verdict(verdict(6, 2, 'FRAUD'), state);
      expect(state.accounts.get('A-1')!.balance).toBe(90_000);
      expect(state.accounts.get('A-2')!.balance).toBe(60_000);
      expect(state.holds.get(2)!.status).toBe('CAPTURED');
      expect(total()).toBe(150_000);
    });

    it('FRAUD twice on a released hold restores only once', () => {
      const ev = transfer(2, 10_000);
      ledger.apply(ev, hold, state);
      history(ev);
      ledger.verdict(verdict(3, 2, 'FRAUD'), state);
      ledger.verdict(verdict(4, 2, 'FRAUD'), state);
      expect(state.accounts.get('A-1')!.balance).toBe(100_000);
    });

    it('FRAUD on an approved or declined TRANSFER confirms the payee with no money effect', () => {
      const approved = transfer(2, 1_000, { to: 'X-APP' });
      const declined = transfer(3, 1_000, { to: 'X-DEC' });
      ledger.apply(approved, approve, state);
      ledger.apply(declined, { ...declineFreeze, freeze: false }, state);
      history(approved, declined);
      const before = total();
      ledger.verdict(verdict(4, 2, 'FRAUD'), state);
      ledger.verdict(verdict(5, 3, 'FRAUD'), state);
      expect([...state.fraud_payees].sort()).toEqual(['X-APP', 'X-DEC']);
      expect(total()).toBe(before);
    });

    it('FRAUD on a non-transfer does not confirm any payee; LEGIT does not confirm', () => {
      const ev = cashout(2, 100);
      ledger.apply(ev, approve, state);
      const tr = transfer(3, 100, { to: 'X-1' });
      ledger.apply(tr, approve, state);
      history(ev, tr);
      ledger.verdict(verdict(4, 2, 'FRAUD'), state);
      ledger.verdict(verdict(5, 3, 'LEGIT'), state);
      expect(state.fraud_payees.size).toBe(0);
    });

    it('unknown ref_seq has no effect', () => {
      const res = ledger.verdict(verdict(3, 99, 'FRAUD'), state);
      expect(res.decision).toBe('ACK');
      expect(total()).toBe(150_000);
    });

    it('a hold resolved after capacity use does not restore capacity', () => {
      const s = makeState(1);
      const ev = transfer(2, 10);
      ledger.apply(ev, hold, s);
      s.history.push(ev);
      ledger.verdict(verdict(3, 2, 'FRAUD'), s);
      const res = ledger.apply(transfer(4, 10), hold, s);
      expect(res.decision).toBe('APPROVE');
      expect(res.reason_codes).toEqual(['HOLD_CAPACITY_EXCEEDED']);
    });
  });

  describe('balance invariants and isolation', () => {
    it('conserves money across a mixed sequence (internal flows only move money)', () => {
      ledger.apply(transfer(2, 10_000, { rail: 'INTERNAL', to: 'A-2' }), approve, state);
      const h = transfer(3, 5_000, { rail: 'INTERNAL', to: 'A-2' });
      ledger.apply(h, hold, state);
      state.history.push(h);
      expect(total() + 5_000).toBe(150_000); // 5000 reserved
      ledger.verdict(verdict(4, 3, 'LEGIT'), state);
      expect(total()).toBe(150_000);
      expect([...state.accounts.values()].every((a) => a.balance >= 0)).toBe(true);
    });

    it('does not touch other sessions or unrelated accounts', () => {
      const other = makeState();
      ledger.apply(transfer(2, 10_000, { rail: 'INTERNAL', to: 'A-2' }), approve, state);
      expect(other.accounts.get('A-1')!.balance).toBe(100_000);
      expect(other.accounts.get('A-2')!.balance).toBe(50_000);
    });

    it('rejects unsafe integers and non-positive amounts', () => {
      expect(() => ledger.apply(salary(2, Number.MAX_SAFE_INTEGER), approve, state)).toThrow();
      expect(() => ledger.apply(salary(2, 0), approve, state)).toThrow(ApiError);
      expect(() => ledger.apply(salary(2, 1.5), approve, state)).toThrow(ApiError);
      expect(total()).toBe(150_000);
    });

    it('apply rejects non-money events', () => {
      expect(() => ledger.apply(verdict(2, 1, 'LEGIT'), approve, state)).toThrow();
    });
  });
});
