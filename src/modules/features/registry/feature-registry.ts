import { MONEY_OUT_TYPES } from '../../../common/constants/event-groups';
import type { Event } from '../../../common/types/event.types';
import { getEventPath } from '../event-path';
import type { FeatureDefinition } from './types';

const OUT = [...MONEY_OUT_TYPES] as const;
const TRANSFER = ['TRANSFER'] as const;
const MFS = ['MFS_CASHOUT'] as const;
const CARD = ['CARD_TXN'] as const;
const BILL = ['BILL_PAY'] as const;
const LOGIN = ['LOGIN'] as const;
const TRANSFER_OR_LOGIN = ['TRANSFER', 'LOGIN'] as const;
const TRANSFER_OR_MFS = ['TRANSFER', 'MFS_CASHOUT'] as const;
const LOGIN_OR_TRANSFER = ['LOGIN', 'TRANSFER'] as const;

function amountAtLeast(min: number) {
  return (candidate: Event): boolean => {
    const amount = getEventPath(candidate, 'amount');
    return typeof amount === 'number' && amount >= min;
  };
}

function amountAtMost(max: number) {
  return (candidate: Event): boolean => {
    const amount = getEventPath(candidate, 'amount');
    return typeof amount === 'number' && amount <= max;
  };
}

function successEquals(expected: boolean) {
  return (candidate: Event): boolean => getEventPath(candidate, 'success') === expected;
}

function firstSeenMissingOrNull(candidate: Event): boolean {
  const firstSeen = getEventPath(candidate, 'counterparty.first_seen');
  return firstSeen === undefined || firstSeen === null;
}

function def(
  partial: FeatureDefinition,
): FeatureDefinition {
  return partial;
}

/**
 * Complete official `f.*` registry (Rule Language §2).
 * Window variants are expanded explicitly — no invented windows.
 */
export const FEATURE_REGISTRY: readonly FeatureDefinition[] = [
  def({
    keyword: 'f.agents_90m',
    resultType: 'integer',
    eventTypes: MFS,
    key: 'account_id',
    windowMinutes: 90,
    includeCurrent: true,
    aggregation: 'distinct',
    valuePath: 'agent_id',
    empty: 'zero',
  }),
  def({
    keyword: 'f.bills_20m',
    resultType: 'integer',
    eventTypes: BILL,
    key: 'account_id',
    windowMinutes: 20,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  def({
    keyword: 'f.card_30m',
    resultType: 'integer',
    eventTypes: CARD,
    key: 'card_id',
    windowMinutes: 30,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  def({
    keyword: 'f.card_cnt_5m',
    resultType: 'integer',
    eventTypes: CARD,
    key: 'card_id',
    windowMinutes: 5,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  def({
    keyword: 'f.card_count_10m',
    resultType: 'integer',
    eventTypes: CARD,
    key: 'card_id',
    windowMinutes: 10,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  def({
    keyword: 'f.card_max_120m',
    resultType: 'integer',
    eventTypes: CARD,
    key: 'card_id',
    windowMinutes: 120,
    includeCurrent: true,
    aggregation: 'max_amount',
    empty: 'missing',
  }),
  def({
    keyword: 'f.card_max_30m',
    resultType: 'integer',
    eventTypes: CARD,
    key: 'card_id',
    windowMinutes: 30,
    includeCurrent: false,
    aggregation: 'max_amount',
    empty: 'missing',
  }),
  def({
    keyword: 'f.card_txn_15m',
    resultType: 'integer',
    eventTypes: CARD,
    key: 'card_id',
    windowMinutes: 15,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  def({
    keyword: 'f.cash_count_60m',
    resultType: 'integer',
    eventTypes: MFS,
    key: 'customer.id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  def({
    keyword: 'f.cash_max_45m',
    resultType: 'integer',
    eventTypes: MFS,
    key: 'account_id',
    windowMinutes: 45,
    includeCurrent: false,
    aggregation: 'max_amount',
    empty: 'missing',
  }),
  def({
    keyword: 'f.cashouts_10m',
    resultType: 'integer',
    eventTypes: MFS,
    key: 'account_id',
    windowMinutes: 10,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  def({
    keyword: 'f.cp_senders_30m',
    resultType: 'integer',
    eventTypes: TRANSFER,
    key: 'counterparty.account_id',
    windowMinutes: 30,
    includeCurrent: true,
    aggregation: 'distinct',
    valuePath: 'account_id',
    empty: 'zero',
  }),
  def({
    keyword: 'f.cust_amt_60m',
    resultType: 'integer',
    eventTypes: TRANSFER_OR_LOGIN,
    key: 'customer.id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'sum_amount',
    empty: 'zero',
  }),
  def({
    keyword: 'f.dev_big_60m',
    resultType: 'integer',
    eventTypes: TRANSFER_OR_MFS,
    key: 'device_id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'count',
    filter: amountAtLeast(10_000),
    empty: 'zero',
  }),
  def({
    keyword: 'f.dev_fail_30m',
    resultType: 'integer',
    eventTypes: LOGIN,
    key: 'device_id',
    windowMinutes: 30,
    includeCurrent: false,
    aggregation: 'count',
    filter: successEquals(false),
    empty: 'zero',
  }),
  def({
    keyword: 'f.dev_people_60m',
    resultType: 'integer',
    eventTypes: LOGIN_OR_TRANSFER,
    key: 'device_id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'distinct',
    valuePath: 'customer.id',
    empty: 'zero',
  }),
  def({
    keyword: 'f.devices_60m',
    resultType: 'integer',
    eventTypes: LOGIN,
    key: 'customer.id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'distinct',
    valuePath: 'device_id',
    empty: 'zero',
  }),
  def({
    keyword: 'f.failed_25m',
    resultType: 'integer',
    eventTypes: LOGIN,
    key: 'customer.id',
    windowMinutes: 25,
    includeCurrent: false,
    aggregation: 'count',
    filter: successEquals(false),
    empty: 'zero',
  }),
  ...([20, 30, 45, 60] as const).map((window) =>
    def({
      keyword: `f.failed_logins_${window}m`,
      resultType: 'integer',
      eventTypes: LOGIN,
      key: 'customer.id',
      windowMinutes: window,
      includeCurrent: false,
      aggregation: 'count',
      filter: successEquals(false),
      empty: 'zero',
    }),
  ),
  def({
    keyword: 'f.last_memo',
    resultType: 'string',
    eventTypes: TRANSFER,
    key: 'account_id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'latest',
    valuePath: 'memo',
    empty: 'missing',
  }),
  def({
    keyword: 'f.last_out_memo',
    resultType: 'string',
    eventTypes: TRANSFER_OR_MFS,
    key: 'account_id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'latest',
    valuePath: 'memo',
    empty: 'missing',
  }),
  def({
    keyword: 'f.last_reset_method',
    resultType: 'string',
    eventTypes: ['PASSWORD_RESET'],
    key: 'customer.id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'latest',
    valuePath: 'method',
    empty: 'missing',
  }),
  def({
    keyword: 'f.mins_since_device_change',
    resultType: 'integer',
    eventTypes: ['DEVICE_CHANGE'],
    key: 'customer.id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'mins_since',
    empty: 'missing',
  }),
  def({
    keyword: 'f.mins_since_fail',
    resultType: 'integer',
    eventTypes: LOGIN,
    key: 'customer.id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'mins_since',
    filter: successEquals(false),
    empty: 'missing',
  }),
  def({
    keyword: 'f.mins_since_login',
    resultType: 'integer',
    eventTypes: LOGIN,
    key: 'customer.id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'mins_since',
    filter: successEquals(true),
    empty: 'missing',
  }),
  def({
    keyword: 'f.mins_since_out',
    resultType: 'integer',
    eventTypes: OUT,
    key: 'account_id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'mins_since',
    empty: 'missing',
  }),
  def({
    keyword: 'f.mins_since_reset',
    resultType: 'integer',
    eventTypes: ['PASSWORD_RESET'],
    key: 'customer.id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'mins_since',
    empty: 'missing',
  }),
  def({
    keyword: 'f.mins_since_sim_swap',
    resultType: 'integer',
    eventTypes: ['SIM_SWAP'],
    key: 'customer.id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'mins_since',
    empty: 'missing',
  }),
  def({
    keyword: 'f.new_device',
    resultType: 'string',
    eventTypes: ['DEVICE_CHANGE'],
    key: 'customer.id',
    windowMinutes: null,
    includeCurrent: false,
    aggregation: 'latest',
    valuePath: 'new_device_id',
    empty: 'missing',
  }),
  def({
    keyword: 'f.out_cnt_60m',
    resultType: 'integer',
    eventTypes: OUT,
    key: 'account_id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'count',
    empty: 'zero',
  }),
  ...([10, 15, 20, 25, 30] as const).map((window) =>
    def({
      keyword: `f.out_count_${window}m`,
      resultType: 'integer',
      eventTypes: OUT,
      key: 'account_id',
      windowMinutes: window,
      includeCurrent: false,
      aggregation: 'count',
      empty: 'zero',
    }),
  ),
  def({
    keyword: 'f.out_new_sum_90m',
    resultType: 'integer',
    eventTypes: TRANSFER,
    key: 'account_id',
    windowMinutes: 90,
    includeCurrent: false,
    aggregation: 'sum_amount',
    filter: firstSeenMissingOrNull,
    empty: 'zero',
  }),
  def({
    keyword: 'f.out_sum_30m_inc',
    resultType: 'integer',
    eventTypes: OUT,
    key: 'account_id',
    windowMinutes: 30,
    includeCurrent: true,
    aggregation: 'sum_amount',
    empty: 'zero',
  }),
  ...([15, 30, 60, 90] as const).map((window) =>
    def({
      keyword: `f.out_sum_${window}m`,
      resultType: 'integer',
      eventTypes: OUT,
      key: 'account_id',
      windowMinutes: window,
      includeCurrent: false,
      aggregation: 'sum_amount',
      empty: 'zero',
    }),
  ),
  def({
    keyword: 'f.payers_60m',
    resultType: 'integer',
    eventTypes: TRANSFER,
    key: 'counterparty.account_id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'distinct',
    valuePath: 'account_id',
    empty: 'zero',
  }),
  def({
    keyword: 'f.senders_15m',
    resultType: 'integer',
    eventTypes: TRANSFER,
    key: 'counterparty.account_id',
    windowMinutes: 15,
    includeCurrent: true,
    aggregation: 'distinct',
    valuePath: 'account_id',
    empty: 'zero',
  }),
  def({
    keyword: 'f.senders_to_cp_60m',
    resultType: 'integer',
    eventTypes: TRANSFER,
    key: 'counterparty.account_id',
    windowMinutes: 60,
    includeCurrent: true,
    aggregation: 'distinct',
    valuePath: 'account_id',
    empty: 'zero',
  }),
  def({
    keyword: 'f.small_card_10m',
    resultType: 'integer',
    eventTypes: CARD,
    key: 'card_id',
    windowMinutes: 10,
    includeCurrent: false,
    aggregation: 'count',
    filter: amountAtMost(100),
    empty: 'zero',
  }),
  def({
    keyword: 'f.tr_max_60m',
    resultType: 'integer',
    eventTypes: TRANSFER,
    key: 'account_id',
    windowMinutes: 60,
    includeCurrent: false,
    aggregation: 'max_amount',
    empty: 'missing',
  }),
];

export const FEATURE_BY_KEYWORD: ReadonlyMap<string, FeatureDefinition> =
  new Map(FEATURE_REGISTRY.map((feature) => [feature.keyword, feature]));

export function getFeatureDefinition(
  keyword: string,
): FeatureDefinition | undefined {
  return FEATURE_BY_KEYWORD.get(keyword);
}
