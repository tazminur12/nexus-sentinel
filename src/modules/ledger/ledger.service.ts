import { Injectable } from '@nestjs/common';

/**
 * The ledger.
 *
 * Keeps the bank's money right (Problem Statement §10.1):
 *
 * - an account starts the night with the balance in `config.accounts`;
 * - the available balance is what is left after every approved debit, every
 *   reserved hold and every credit;
 * - `APPROVE` on a money-out event debits the amount, `HOLD` reserves it
 *   until an analyst decides, `DECLINE` changes nothing;
 * - money coming in is always credited, even into a frozen account;
 * - an approved `INTERNAL` transfer credits the receiving account at once,
 *   a held one only if an analyst later says `LEGIT`.
 *
 * Concurrent requests for the same account must not both spend the same
 * Taka, so the ledger serialises the money effect per account.
 *
 * Phase 01 prepares the seam only — no money moves yet.
 */
@Injectable()
export class LedgerService {
  /**
   * The available balance of an account.
   *
   * Throws until the ledger lands in Phase 02.
   */
  balanceOf(_accountId: string): never {
    throw new Error('The ledger is not implemented yet (Phase 02).');
  }
}
