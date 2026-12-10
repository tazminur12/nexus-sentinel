import type { Event } from '../../../common/types/event.types';

/** Grouping key paths on the current / history event (RL §2). */
export type FeatureKeyPath =
  | 'account_id'
  | 'customer.id'
  | 'device_id'
  | 'card_id'
  | 'counterparty.account_id';

export type FeatureAggregation =
  | 'count'
  | 'sum_amount'
  | 'max_amount'
  | 'distinct'
  | 'latest'
  | 'mins_since';

export type EmptyHistoryBehavior = 'zero' | 'missing';

/**
 * Declarative feature definition (Rule Language §1.6 / §2).
 * Calculators interpret this table; they do not invent windows.
 */
export interface FeatureDefinition {
  keyword: string;
  resultType: 'integer' | 'string' | 'boolean';
  /** History / current event types that may qualify. */
  eventTypes: readonly string[];
  key: FeatureKeyPath;
  /**
   * Window length in minutes. `null` means all earlier history (no time window).
   */
  windowMinutes: number | null;
  includeCurrent: boolean;
  aggregation: FeatureAggregation;
  /** Field path for distinct / latest (relative to the event). */
  valuePath?: string;
  /**
   * Extra predicate on a candidate event (history or current).
   * Receives the candidate and the current event.
   */
  filter?: (candidate: Event, current: Event) => boolean;
  empty: EmptyHistoryBehavior;
}
