import type {
  AgeBand,
  CustomerSegment,
  EntryMode,
  Rail,
  Verdict,
} from '../constants/enums';
import type { EventType } from '../constants/event-types';
import type { RawRuleset } from './rule.types';

/**
 * Request-side domain types for the Night Watch API.
 *
 * Field names, optionality and enum values follow Problem Statement §7.
 * Amounts, balances and other monetary integers are whole Taka and may
 * exceed 32 bits; they are represented as JavaScript `number` (JSON integer
 * / IEEE double, safe through 2^53 − 1). Do not use bitwise operators on them.
 */

/** A timestamp as sent by the grader: `YYYY-MM-DDTHH:MM:SS+06:00`. */
export type Timestamp = string;

/** A calendar date as sent on `counterparty.first_seen`: `YYYY-MM-DD`. */
export type CalendarDate = string;

export interface CustomerBlock {
  id: string;
  segment: CustomerSegment;
  age_band: AgeBand;
  account_age_days: number;
  last_active_days: number;
  /** Average monthly outgoing amount in Taka. May be 0. */
  avg_monthly_out: number;
  home_geo: string;
}

export interface CounterpartyBlock {
  account_id: string;
  bank: string;
  name: string;
  /**
   * Date this customer first paid this payee, or null if never.
   * The key itself is required (PS §7.6).
   */
  first_seen: CalendarDate | null;
}

export interface BeneficiaryBlock {
  account_id: string;
  bank: string;
  name: string;
}

export interface MerchantBlock {
  id: string;
  category: string;
  country: string;
}

/** One account of the night, as declared in `SESSION_START.config.accounts`. */
export interface AccountConfig {
  account_id: string;
  customer_id: string;
  /** Opening balance in whole Taka. */
  balance: number;
}

/** Night-wide configuration carried by `SESSION_START` (PS §7.7). */
export interface SessionConfig {
  night_start: Timestamp;
  night_end: Timestamp;
  hold_capacity_per_hour: number;
  /** Session-specific gap wait; never hardcoded. */
  gap_timeout_ms: number;
  accounts: AccountConfig[];
  /** Ruleset in force from the start of the night (Rule Language §1). */
  rules: RawRuleset;
}

/** Envelope fields present on every event (PS §7.2). */
export interface EventEnvelope {
  session_id: string;
  seq: number;
  ts: Timestamp;
  received_at: Timestamp;
}

export interface SessionStartEvent extends EventEnvelope {
  type: 'SESSION_START';
  config: SessionConfig;
}

export interface SessionEndEvent extends EventEnvelope {
  type: 'SESSION_END';
}

export interface RulesUpdateEvent extends EventEnvelope {
  type: 'RULES_UPDATE';
  rules: RawRuleset;
}

export interface LoginEvent extends EventEnvelope {
  type: 'LOGIN';
  customer: CustomerBlock;
  device_id: string;
  geo: string;
  success: boolean;
}

export interface DeviceChangeEvent extends EventEnvelope {
  type: 'DEVICE_CHANGE';
  customer: CustomerBlock;
  old_device_id: string;
  new_device_id: string;
}

export interface SimSwapEvent extends EventEnvelope {
  type: 'SIM_SWAP';
  customer: CustomerBlock;
}

export interface PasswordResetEvent extends EventEnvelope {
  type: 'PASSWORD_RESET';
  customer: CustomerBlock;
  device_id: string;
  method: string;
}

export interface BeneficiaryAddEvent extends EventEnvelope {
  type: 'BENEFICIARY_ADD';
  customer: CustomerBlock;
  beneficiary: BeneficiaryBlock;
}

export interface TransferEvent extends EventEnvelope {
  type: 'TRANSFER';
  customer: CustomerBlock;
  account_id: string;
  amount: number;
  rail: Rail;
  device_id: string;
  geo: string;
  counterparty: CounterpartyBlock;
  /** Optional; may be absent or null (PS §7.3). */
  memo?: string | null;
}

export interface MfsCashoutEvent extends EventEnvelope {
  type: 'MFS_CASHOUT';
  customer: CustomerBlock;
  account_id: string;
  amount: number;
  agent_id: string;
  geo: string;
  memo?: string | null;
}

export interface CardTxnEvent extends EventEnvelope {
  type: 'CARD_TXN';
  customer: CustomerBlock;
  account_id: string;
  amount: number;
  card_id: string;
  merchant: MerchantBlock;
  entry_mode: EntryMode;
}

export interface BillPayEvent extends EventEnvelope {
  type: 'BILL_PAY';
  customer: CustomerBlock;
  account_id: string;
  amount: number;
  biller_category: string;
}

export interface SalaryCreditEvent extends EventEnvelope {
  type: 'SALARY_CREDIT';
  customer: CustomerBlock;
  account_id: string;
  amount: number;
  source: string;
}

export interface RemittanceInEvent extends EventEnvelope {
  type: 'REMITTANCE_IN';
  customer: CustomerBlock;
  account_id: string;
  amount: number;
  source_country: string;
}

export interface AnalystVerdictEvent extends EventEnvelope {
  type: 'ANALYST_VERDICT';
  ref_seq: number;
  verdict: Verdict;
}

/** Validated event: closed discriminated union over official `type` values. */
export type Event =
  | SessionStartEvent
  | SessionEndEvent
  | RulesUpdateEvent
  | LoginEvent
  | DeviceChangeEvent
  | SimSwapEvent
  | PasswordResetEvent
  | BeneficiaryAddEvent
  | TransferEvent
  | MfsCashoutEvent
  | CardTxnEvent
  | BillPayEvent
  | SalaryCreditEvent
  | RemittanceInEvent
  | AnalystVerdictEvent;

export type MoneyInEvent = SalaryCreditEvent | RemittanceInEvent;
export type MoneyOutEvent =
  | TransferEvent
  | MfsCashoutEvent
  | CardTxnEvent
  | BillPayEvent;
export type MoneyEvent = MoneyInEvent | MoneyOutEvent;

export type MoneyInType = MoneyInEvent['type'];
export type MoneyOutType = MoneyOutEvent['type'];

export function isMoneyInEvent(event: Event): event is MoneyInEvent {
  return event.type === 'SALARY_CREDIT' || event.type === 'REMITTANCE_IN';
}

export function isMoneyOutEvent(event: Event): event is MoneyOutEvent {
  return (
    event.type === 'TRANSFER' ||
    event.type === 'MFS_CASHOUT' ||
    event.type === 'CARD_TXN' ||
    event.type === 'BILL_PAY'
  );
}

export function isMoneyEvent(event: Event): event is MoneyEvent {
  return isMoneyInEvent(event) || isMoneyOutEvent(event);
}

/** Narrow an already-validated event by its `type` literal. */
export type EventOfType<T extends EventType> = Extract<Event, { type: T }>;
