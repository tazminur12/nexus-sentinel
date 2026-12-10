import type { Event, SessionConfig } from '../../common/types/event.types';
import type { SessionSnapshot } from '../../common/types/session.types';
import { createSessionState, toSessionSnapshot } from '../../infrastructure/storage/session.store';

const baseCustomer = {
  id: 'C-1',
  segment: 'SALARIED' as const,
  age_band: '26-35' as const,
  account_age_days: 100,
  last_active_days: 1,
  avg_monthly_out: 30_000,
  home_geo: 'Rajshahi',
};

export function makeConfig(): SessionConfig {
  return {
    night_start: '2026-12-10T22:00:00+06:00',
    night_end: '2026-12-11T04:00:00+06:00',
    hold_capacity_per_hour: 5,
    gap_timeout_ms: 1500,
    accounts: [
      { account_id: 'A-1', customer_id: 'C-1', balance: 80_000 },
      { account_id: 'A-2', customer_id: 'C-2', balance: 10_000 },
    ],
    rules: {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [],
    },
  };
}

export function snapshotWith(
  history: Event[],
  options?: {
    balance?: number;
    fraud?: string[];
  },
): SessionSnapshot {
  const state = createSessionState('S-test', makeConfig());
  state.history.push(...history);
  if (options?.balance !== undefined) {
    const account = state.accounts.get('A-1');
    if (account) {
      account.balance = options.balance;
    }
  }
  for (const payee of options?.fraud ?? []) {
    state.fraud_payees.add(payee);
  }
  return toSessionSnapshot(state);
}

export function transfer(partial: {
  seq: number;
  ts: string;
  amount?: number;
  account_id?: string;
  customer_id?: string;
  device_id?: string;
  geo?: string;
  first_seen?: string | null;
  counterparty?: string;
  memo?: string | null;
}): Event {
  return {
    session_id: 'S-test',
    seq: partial.seq,
    type: 'TRANSFER',
    ts: partial.ts,
    received_at: partial.ts,
    customer: { ...baseCustomer, id: partial.customer_id ?? 'C-1' },
    account_id: partial.account_id ?? 'A-1',
    amount: partial.amount ?? 1000,
    rail: 'NPSB',
    device_id: partial.device_id ?? 'D-1',
    geo: partial.geo ?? 'Dhaka',
    counterparty: {
      account_id: partial.counterparty ?? 'X-1',
      bank: 'Other',
      name: 'Payee',
      first_seen: partial.first_seen === undefined ? null : partial.first_seen,
    },
    memo: partial.memo,
  };
}

export function login(partial: {
  seq: number;
  ts: string;
  success: boolean;
  customer_id?: string;
  device_id?: string;
}): Event {
  return {
    session_id: 'S-test',
    seq: partial.seq,
    type: 'LOGIN',
    ts: partial.ts,
    received_at: partial.ts,
    customer: { ...baseCustomer, id: partial.customer_id ?? 'C-1' },
    device_id: partial.device_id ?? 'D-1',
    geo: 'Dhaka',
    success: partial.success,
  };
}

export function simSwap(partial: {
  seq: number;
  ts: string;
  customer_id?: string;
}): Event {
  return {
    session_id: 'S-test',
    seq: partial.seq,
    type: 'SIM_SWAP',
    ts: partial.ts,
    received_at: partial.ts,
    customer: { ...baseCustomer, id: partial.customer_id ?? 'C-1' },
  };
}

export function cardTxn(partial: {
  seq: number;
  ts: string;
  amount?: number;
  card_id?: string;
  account_id?: string;
}): Event {
  return {
    session_id: 'S-test',
    seq: partial.seq,
    type: 'CARD_TXN',
    ts: partial.ts,
    received_at: partial.ts,
    customer: { ...baseCustomer },
    account_id: partial.account_id ?? 'A-1',
    amount: partial.amount ?? 50,
    card_id: partial.card_id ?? 'K-1',
    merchant: { id: 'M-1', category: 'GROCERY', country: 'BD' },
    entry_mode: 'POS',
  };
}

export function beneficiaryAdd(partial: {
  seq: number;
  ts: string;
  account_id: string;
}): Event {
  return {
    session_id: 'S-test',
    seq: partial.seq,
    type: 'BENEFICIARY_ADD',
    ts: partial.ts,
    received_at: partial.ts,
    customer: { ...baseCustomer },
    beneficiary: {
      account_id: partial.account_id,
      bank: 'Other',
      name: 'Payee',
    },
  };
}
