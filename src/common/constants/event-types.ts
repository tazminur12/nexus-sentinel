/**
 * Event types the grader may send.
 *
 * Source: Night Watch Problem Statement §7.3. The list is closed: an unknown
 * `type` is answered with `400 UNKNOWN_TYPE`.
 */
export const EVENT_TYPES = [
  'SESSION_START',
  'SESSION_END',
  'RULES_UPDATE',
  'LOGIN',
  'DEVICE_CHANGE',
  'SIM_SWAP',
  'PASSWORD_RESET',
  'BENEFICIARY_ADD',
  'TRANSFER',
  'MFS_CASHOUT',
  'CARD_TXN',
  'BILL_PAY',
  'SALARY_CREDIT',
  'REMITTANCE_IN',
  'ANALYST_VERDICT',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

/** True when `value` is one of the known event types. */
export function isEventType(value: unknown): value is EventType {
  return typeof value === 'string' && (EVENT_TYPES as readonly string[]).includes(value);
}
