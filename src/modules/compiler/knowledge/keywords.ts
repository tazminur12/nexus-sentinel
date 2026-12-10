/**
 * Official Night Watch keyword table (Rule Language §1.5–§1.6, §2).
 *
 * Unknown facts are missing at evaluation time — they are NOT automatic
 * compilation failures. This registry is for prompts, semantic checks and
 * the feature engine (Phase 06).
 */

export type KeywordKind = 'event_type' | 'event_field' | 'builtin' | 'feature';

export interface KeywordEntry {
  keyword: string;
  kind: KeywordKind;
  /** Plain-language meaning for the compiler prompt. */
  meaning: string;
}

/** Event-type names the desk may refer to by meaning (RL §2). */
export const EVENT_TYPE_KEYWORDS: readonly KeywordEntry[] = [
  { keyword: 'LOGIN', kind: 'event_type', meaning: 'login' },
  { keyword: 'DEVICE_CHANGE', kind: 'event_type', meaning: 'device change' },
  { keyword: 'SIM_SWAP', kind: 'event_type', meaning: 'SIM swap' },
  { keyword: 'PASSWORD_RESET', kind: 'event_type', meaning: 'password reset' },
  { keyword: 'BENEFICIARY_ADD', kind: 'event_type', meaning: 'beneficiary add' },
  { keyword: 'TRANSFER', kind: 'event_type', meaning: 'transfer' },
  { keyword: 'MFS_CASHOUT', kind: 'event_type', meaning: 'MFS cash-out' },
  { keyword: 'CARD_TXN', kind: 'event_type', meaning: 'card payment' },
  { keyword: 'BILL_PAY', kind: 'event_type', meaning: 'bill payment' },
  { keyword: 'SALARY_CREDIT', kind: 'event_type', meaning: 'salary credit' },
  {
    keyword: 'REMITTANCE_IN',
    kind: 'event_type',
    meaning: 'incoming remittance',
  },
  { keyword: 'ANALYST_VERDICT', kind: 'event_type', meaning: 'analyst verdict' },
] as const;

export const EVENT_FIELD_KEYWORDS: readonly KeywordEntry[] = [
  { keyword: 'event.type', kind: 'event_field', meaning: 'The event type' },
  {
    keyword: 'event.amount',
    kind: 'event_field',
    meaning: 'Amount in whole Taka (money events)',
  },
  {
    keyword: 'event.account_id',
    kind: 'event_field',
    meaning: "Customer's own account (money events)",
  },
  { keyword: 'event.customer.id', kind: 'event_field', meaning: 'The customer' },
  {
    keyword: 'event.customer.segment',
    kind: 'event_field',
    meaning: 'STUDENT | SALARIED | BUSINESS | ELDERLY | EXPAT_FAMILY | GENERAL',
  },
  {
    keyword: 'event.customer.age_band',
    kind: 'event_field',
    meaning: '18-25 | 26-35 | 36-45 | 46-59 | 60+',
  },
  {
    keyword: 'event.customer.account_age_days',
    kind: 'event_field',
    meaning: 'Days since the account was opened',
  },
  {
    keyword: 'event.customer.last_active_days',
    kind: 'event_field',
    meaning: 'Days since last activity before tonight',
  },
  {
    keyword: 'event.customer.avg_monthly_out',
    kind: 'event_field',
    meaning: 'Average monthly outgoing amount in Taka',
  },
  {
    keyword: 'event.customer.home_geo',
    kind: 'event_field',
    meaning: "Customer's usual city or district",
  },
  { keyword: 'event.geo', kind: 'event_field', meaning: 'Where this event was made' },
  { keyword: 'event.device_id', kind: 'event_field', meaning: 'Device used' },
  {
    keyword: 'event.rail',
    kind: 'event_field',
    meaning: 'NPSB | BEFTN | RTGS | INTERNAL',
  },
  {
    keyword: 'event.memo',
    kind: 'event_field',
    meaning: 'Free text on transfer/MFS; may be absent or null',
  },
  {
    keyword: 'event.counterparty.account_id',
    kind: 'event_field',
    meaning: "Payee's account (transfer)",
  },
  {
    keyword: 'event.counterparty.bank',
    kind: 'event_field',
    meaning: "Payee's bank (transfer)",
  },
  {
    keyword: 'event.counterparty.name',
    kind: 'event_field',
    meaning: "Payee's name (transfer)",
  },
  {
    keyword: 'event.counterparty.first_seen',
    kind: 'event_field',
    meaning: 'Date first paid this payee, or null (transfer)',
  },
  { keyword: 'event.agent_id', kind: 'event_field', meaning: 'MFS agent id' },
  { keyword: 'event.card_id', kind: 'event_field', meaning: 'Card used' },
  { keyword: 'event.merchant.id', kind: 'event_field', meaning: 'Merchant id' },
  {
    keyword: 'event.merchant.category',
    kind: 'event_field',
    meaning: 'Merchant category e.g. GROCERY',
  },
  {
    keyword: 'event.merchant.country',
    kind: 'event_field',
    meaning: 'Merchant country e.g. BD',
  },
  {
    keyword: 'event.entry_mode',
    kind: 'event_field',
    meaning: 'ONLINE | POS',
  },
  {
    keyword: 'event.biller_category',
    kind: 'event_field',
    meaning: 'Bill kind e.g. ELECTRICITY',
  },
  { keyword: 'event.source', kind: 'event_field', meaning: 'Who paid the salary' },
  {
    keyword: 'event.source_country',
    kind: 'event_field',
    meaning: 'Remittance source country',
  },
  {
    keyword: 'event.success',
    kind: 'event_field',
    meaning: 'Whether the login worked',
  },
  {
    keyword: 'event.old_device_id',
    kind: 'event_field',
    meaning: 'Device before change',
  },
  {
    keyword: 'event.new_device_id',
    kind: 'event_field',
    meaning: 'Device after change',
  },
  {
    keyword: 'event.method',
    kind: 'event_field',
    meaning: 'Password reset method e.g. SMS_OTP',
  },
  {
    keyword: 'event.beneficiary.account_id',
    kind: 'event_field',
    meaning: 'Saved beneficiary account',
  },
  {
    keyword: 'event.beneficiary.bank',
    kind: 'event_field',
    meaning: 'Saved beneficiary bank',
  },
  {
    keyword: 'event.beneficiary.name',
    kind: 'event_field',
    meaning: 'Saved beneficiary name',
  },
  {
    keyword: 'event.ref_seq',
    kind: 'event_field',
    meaning: 'Earlier seq the verdict is about',
  },
  {
    keyword: 'event.verdict',
    kind: 'event_field',
    meaning: 'FRAUD | LEGIT',
  },
] as const;

export const BUILTIN_FACT_KEYWORDS: readonly KeywordEntry[] = [
  {
    keyword: 'account.balance',
    kind: 'builtin',
    meaning: 'Available balance before event; money-out only',
  },
  {
    keyword: 'txn.hour',
    kind: 'builtin',
    meaning: 'Dhaka clock hour 0–23; money-out only',
  },
  {
    keyword: 'txn.geo_is_home',
    kind: 'builtin',
    meaning: 'geo exactly equals customer.home_geo; money-out with geo',
  },
  {
    keyword: 'txn.amount_pct_of_monthly_avg',
    kind: 'builtin',
    meaning: 'floor(amount * 100 / max(1, avg_monthly_out)); money-out only',
  },
  {
    keyword: 'counterparty.is_new',
    kind: 'builtin',
    meaning: 'first_seen is null; TRANSFER only',
  },
  {
    keyword: 'counterparty.first_seen_days',
    kind: 'builtin',
    meaning: 'Dhaka calendar days since first_seen; TRANSFER only',
  },
  {
    keyword: 'counterparty.confirmed_fraud',
    kind: 'builtin',
    meaning: 'Payee confirmed FRAUD earlier; TRANSFER only',
  },
  {
    keyword: 'counterparty.mins_since_beneficiary_add',
    kind: 'builtin',
    meaning: 'Minutes since matching beneficiary add; TRANSFER only',
  },
] as const;

/** Expanded `f.*` features including all official {N} windows (RL §2). */
export const FEATURE_KEYWORDS: readonly KeywordEntry[] = [
  {
    keyword: 'f.agents_90m',
    kind: 'feature',
    meaning: 'Distinct agent_id in MFS_CASHOUT same account, 90m, +current; 0 if none',
  },
  {
    keyword: 'f.bills_20m',
    kind: 'feature',
    meaning: 'Count BILL_PAY same account, 20m; 0 if none',
  },
  {
    keyword: 'f.card_30m',
    kind: 'feature',
    meaning: 'Count CARD_TXN same card, 30m; 0 if none',
  },
  {
    keyword: 'f.card_cnt_5m',
    kind: 'feature',
    meaning: 'Count CARD_TXN same card, 5m; 0 if none',
  },
  {
    keyword: 'f.card_count_10m',
    kind: 'feature',
    meaning: 'Count CARD_TXN same card, 10m; 0 if none',
  },
  {
    keyword: 'f.card_max_120m',
    kind: 'feature',
    meaning: 'Max CARD_TXN amount same card, 120m, +current; missing if none',
  },
  {
    keyword: 'f.card_max_30m',
    kind: 'feature',
    meaning: 'Max CARD_TXN amount same card, 30m; missing if none',
  },
  {
    keyword: 'f.card_txn_15m',
    kind: 'feature',
    meaning: 'Count CARD_TXN same card, 15m; 0 if none',
  },
  {
    keyword: 'f.cash_count_60m',
    kind: 'feature',
    meaning: 'Count MFS_CASHOUT same customer, 60m; 0 if none',
  },
  {
    keyword: 'f.cash_max_45m',
    kind: 'feature',
    meaning: 'Max MFS_CASHOUT amount same account, 45m; missing if none',
  },
  {
    keyword: 'f.cashouts_10m',
    kind: 'feature',
    meaning: 'Count MFS_CASHOUT same account, 10m; 0 if none',
  },
  {
    keyword: 'f.cp_senders_30m',
    kind: 'feature',
    meaning:
      'Distinct account_id in TRANSFER same payee, 30m, +current; 0 if none',
  },
  {
    keyword: 'f.cust_amt_60m',
    kind: 'feature',
    meaning: 'Sum amount TRANSFER|LOGIN same customer, 60m; 0 if none',
  },
  {
    keyword: 'f.dev_big_60m',
    kind: 'feature',
    meaning: 'Count TRANSFER|MFS amount>=10000 same device, 60m; 0 if none',
  },
  {
    keyword: 'f.dev_fail_30m',
    kind: 'feature',
    meaning: 'Count LOGIN success=false same device, 30m; 0 if none',
  },
  {
    keyword: 'f.dev_people_60m',
    kind: 'feature',
    meaning: 'Distinct customer.id LOGIN|TRANSFER same device, 60m; 0 if none',
  },
  {
    keyword: 'f.devices_60m',
    kind: 'feature',
    meaning: 'Distinct device_id LOGIN same customer, 60m; 0 if none',
  },
  {
    keyword: 'f.failed_25m',
    kind: 'feature',
    meaning: 'Count LOGIN success=false same customer, 25m; 0 if none',
  },
  {
    keyword: 'f.failed_logins_20m',
    kind: 'feature',
    meaning: 'Count LOGIN success=false same customer, 20m; 0 if none',
  },
  {
    keyword: 'f.failed_logins_30m',
    kind: 'feature',
    meaning: 'Count LOGIN success=false same customer, 30m; 0 if none',
  },
  {
    keyword: 'f.failed_logins_45m',
    kind: 'feature',
    meaning: 'Count LOGIN success=false same customer, 45m; 0 if none',
  },
  {
    keyword: 'f.failed_logins_60m',
    kind: 'feature',
    meaning: 'Count LOGIN success=false same customer, 60m; 0 if none',
  },
  {
    keyword: 'f.last_memo',
    kind: 'feature',
    meaning: 'Latest earlier TRANSFER memo same account; missing if none',
  },
  {
    keyword: 'f.last_out_memo',
    kind: 'feature',
    meaning: 'Latest earlier TRANSFER|MFS memo same account; missing if none',
  },
  {
    keyword: 'f.last_reset_method',
    kind: 'feature',
    meaning: 'Latest PASSWORD_RESET method same customer; missing if none',
  },
  {
    keyword: 'f.mins_since_device_change',
    kind: 'feature',
    meaning: 'Minutes since latest DEVICE_CHANGE same customer; missing if none',
  },
  {
    keyword: 'f.mins_since_fail',
    kind: 'feature',
    meaning: 'Minutes since latest failed LOGIN same customer; missing if none',
  },
  {
    keyword: 'f.mins_since_login',
    kind: 'feature',
    meaning: 'Minutes since latest successful LOGIN same customer; missing if none',
  },
  {
    keyword: 'f.mins_since_out',
    kind: 'feature',
    meaning: 'Minutes since latest OUT same account; missing if none',
  },
  {
    keyword: 'f.mins_since_reset',
    kind: 'feature',
    meaning: 'Minutes since latest PASSWORD_RESET same customer; missing if none',
  },
  {
    keyword: 'f.mins_since_sim_swap',
    kind: 'feature',
    meaning: 'Minutes since latest SIM_SWAP same customer; missing if none',
  },
  {
    keyword: 'f.new_device',
    kind: 'feature',
    meaning: 'Latest DEVICE_CHANGE new_device_id same customer; missing if none',
  },
  {
    keyword: 'f.out_cnt_60m',
    kind: 'feature',
    meaning: 'Count OUT same account, 60m; 0 if none',
  },
  {
    keyword: 'f.out_count_10m',
    kind: 'feature',
    meaning: 'Count OUT same account, 10m; 0 if none',
  },
  {
    keyword: 'f.out_count_15m',
    kind: 'feature',
    meaning: 'Count OUT same account, 15m; 0 if none',
  },
  {
    keyword: 'f.out_count_20m',
    kind: 'feature',
    meaning: 'Count OUT same account, 20m; 0 if none',
  },
  {
    keyword: 'f.out_count_25m',
    kind: 'feature',
    meaning: 'Count OUT same account, 25m; 0 if none',
  },
  {
    keyword: 'f.out_count_30m',
    kind: 'feature',
    meaning: 'Count OUT same account, 30m; 0 if none',
  },
  {
    keyword: 'f.out_new_sum_90m',
    kind: 'feature',
    meaning: 'Sum TRANSFER amount where first_seen missing/null, 90m; 0 if none',
  },
  {
    keyword: 'f.out_sum_30m_inc',
    kind: 'feature',
    meaning: 'Sum OUT amount same account, 30m, +current; 0 if none',
  },
  {
    keyword: 'f.out_sum_15m',
    kind: 'feature',
    meaning: 'Sum OUT amount same account, 15m; 0 if none',
  },
  {
    keyword: 'f.out_sum_30m',
    kind: 'feature',
    meaning: 'Sum OUT amount same account, 30m; 0 if none',
  },
  {
    keyword: 'f.out_sum_60m',
    kind: 'feature',
    meaning: 'Sum OUT amount same account, 60m; 0 if none',
  },
  {
    keyword: 'f.out_sum_90m',
    kind: 'feature',
    meaning: 'Sum OUT amount same account, 90m; 0 if none',
  },
  {
    keyword: 'f.payers_60m',
    kind: 'feature',
    meaning: 'Distinct account_id TRANSFER same payee, 60m; 0 if none',
  },
  {
    keyword: 'f.senders_15m',
    kind: 'feature',
    meaning: 'Distinct account_id TRANSFER same payee, 15m, +current; 0 if none',
  },
  {
    keyword: 'f.senders_to_cp_60m',
    kind: 'feature',
    meaning: 'Distinct account_id TRANSFER same payee, 60m, +current; 0 if none',
  },
  {
    keyword: 'f.small_card_10m',
    kind: 'feature',
    meaning: 'Count CARD_TXN amount<=100 same card, 10m; 0 if none',
  },
  {
    keyword: 'f.tr_max_60m',
    kind: 'feature',
    meaning: 'Max TRANSFER amount same account, 60m; missing if none',
  },
] as const;

export const ALL_KNOWN_KEYWORDS: readonly KeywordEntry[] = [
  ...EVENT_TYPE_KEYWORDS,
  ...EVENT_FIELD_KEYWORDS,
  ...BUILTIN_FACT_KEYWORDS,
  ...FEATURE_KEYWORDS,
];

export const KNOWN_FACT_SET: ReadonlySet<string> = new Set(
  [
    ...EVENT_FIELD_KEYWORDS,
    ...BUILTIN_FACT_KEYWORDS,
    ...FEATURE_KEYWORDS,
  ].map((entry) => entry.keyword),
);

export function isKnownFact(fact: string): boolean {
  return KNOWN_FACT_SET.has(fact);
}
