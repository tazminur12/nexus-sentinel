/**
 * Event-type groupings used by the rules and the bank mechanics.
 *
 * Sources: Night Watch Problem Statement §10.1 (money in / money out) and
 * Night Watch Rule Language §2 (feature definitions, which name the event
 * types they count).
 */

/** The only two event types that bring money into an account. */
export const MONEY_IN_TYPES = ['SALARY_CREDIT', 'REMITTANCE_IN'] as const;

/** Transfers, MFS cash-outs, card payments and bill payments. */
export const OUTGOING_PAYMENT_TYPES = [
  'TRANSFER',
  'MFS_CASHOUT',
  'CARD_TXN',
  'BILL_PAY',
] as const;

/** A money-out event is every money event that is not money coming in. */
export const MONEY_OUT_TYPES = [
  'TRANSFER',
  'MFS_CASHOUT',
  'CARD_TXN',
  'BILL_PAY',
] as const;
