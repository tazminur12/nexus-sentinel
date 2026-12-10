import { MONEY_OUT_TYPES } from '../../common/constants/event-groups';
import type { Event } from '../../common/types/event.types';
import type { FactValue } from '../../common/types/rule.types';
import type { SessionSnapshot } from '../../common/types/session.types';
import {
  daysSinceDhakaDate,
  dhakaHour,
  elapsedWholeMinutes,
  parseTimestamp,
} from '../../common/utils/time';
import { getEventPath } from './event-path';

const MONEY_OUT = new Set<string>(MONEY_OUT_TYPES);

/**
 * Built-in facts (Rule Language §1.5).
 * Non-applicable → missing (`null`).
 */
export function resolveBuiltinFact(
  keyword: string,
  event: Event,
  snapshot: SessionSnapshot,
): FactValue | undefined {
  switch (keyword) {
    case 'account.balance':
      return resolveAccountBalance(event, snapshot);
    case 'txn.hour':
      return resolveTxnHour(event);
    case 'txn.geo_is_home':
      return resolveGeoIsHome(event);
    case 'txn.amount_pct_of_monthly_avg':
      return resolveAmountPct(event);
    case 'counterparty.is_new':
      return resolveCounterpartyIsNew(event);
    case 'counterparty.first_seen_days':
      return resolveFirstSeenDays(event);
    case 'counterparty.confirmed_fraud':
      return resolveConfirmedFraud(event, snapshot);
    case 'counterparty.mins_since_beneficiary_add':
      return resolveMinsSinceBeneficiaryAdd(event, snapshot);
    default:
      return undefined;
  }
}

function isMoneyOut(event: Event): boolean {
  return MONEY_OUT.has(event.type);
}

function resolveAccountBalance(
  event: Event,
  snapshot: SessionSnapshot,
): FactValue {
  if (!isMoneyOut(event)) {
    return null;
  }

  const accountId = getEventPath(event, 'account_id');
  if (typeof accountId !== 'string') {
    return null;
  }

  const account = snapshot.accounts.get(accountId);
  return account ? account.balance : null;
}

function resolveTxnHour(event: Event): FactValue {
  if (!isMoneyOut(event)) {
    return null;
  }

  const epoch = parseTimestamp(event.ts);
  return epoch === null ? null : dhakaHour(epoch);
}

function resolveGeoIsHome(event: Event): FactValue {
  if (!isMoneyOut(event)) {
    return null;
  }

  const geo = getEventPath(event, 'geo');
  if (typeof geo !== 'string') {
    // Money-out without geo (e.g. CARD_TXN / BILL_PAY) → missing.
    return null;
  }

  const home = getEventPath(event, 'customer.home_geo');
  if (typeof home !== 'string') {
    return null;
  }

  return geo === home;
}

function resolveAmountPct(event: Event): FactValue {
  if (!isMoneyOut(event)) {
    return null;
  }

  const amount = getEventPath(event, 'amount');
  const avg = getEventPath(event, 'customer.avg_monthly_out');
  if (typeof amount !== 'number' || typeof avg !== 'number') {
    return null;
  }

  return Math.floor((amount * 100) / Math.max(1, avg));
}

function resolveCounterpartyIsNew(event: Event): FactValue {
  if (event.type !== 'TRANSFER') {
    return null;
  }

  const firstSeen = getEventPath(event, 'counterparty.first_seen');
  return firstSeen === null;
}

function resolveFirstSeenDays(event: Event): FactValue {
  if (event.type !== 'TRANSFER') {
    return null;
  }

  const firstSeen = getEventPath(event, 'counterparty.first_seen');
  if (typeof firstSeen !== 'string') {
    return null;
  }

  const epoch = parseTimestamp(event.ts);
  if (epoch === null) {
    return null;
  }

  return daysSinceDhakaDate(firstSeen, epoch);
}

function resolveConfirmedFraud(
  event: Event,
  snapshot: SessionSnapshot,
): FactValue {
  if (event.type !== 'TRANSFER') {
    return null;
  }

  const payee = getEventPath(event, 'counterparty.account_id');
  if (typeof payee !== 'string') {
    return null;
  }

  return snapshot.fraud_payees.has(payee);
}

function resolveMinsSinceBeneficiaryAdd(
  event: Event,
  snapshot: SessionSnapshot,
): FactValue {
  if (event.type !== 'TRANSFER') {
    return null;
  }

  const customerId = getEventPath(event, 'customer.id');
  const payee = getEventPath(event, 'counterparty.account_id');
  if (typeof customerId !== 'string' || typeof payee !== 'string') {
    return null;
  }

  const currentEpoch = parseTimestamp(event.ts);
  if (currentEpoch === null) {
    return null;
  }

  let latest: Event | null = null;
  for (const past of snapshot.history) {
    if (past.type !== 'BENEFICIARY_ADD') {
      continue;
    }
    if (getEventPath(past, 'customer.id') !== customerId) {
      continue;
    }
    if (getEventPath(past, 'beneficiary.account_id') !== payee) {
      continue;
    }
    if (!latest || past.seq > latest.seq) {
      latest = past;
    }
  }

  if (!latest) {
    return null;
  }

  const pastEpoch = parseTimestamp(latest.ts);
  if (pastEpoch === null) {
    return null;
  }

  return elapsedWholeMinutes(pastEpoch, currentEpoch);
}

export const BUILTIN_FACT_NAMES = [
  'account.balance',
  'txn.hour',
  'txn.geo_is_home',
  'txn.amount_pct_of_monthly_avg',
  'counterparty.is_new',
  'counterparty.first_seen_days',
  'counterparty.confirmed_fraud',
  'counterparty.mins_since_beneficiary_add',
] as const;
