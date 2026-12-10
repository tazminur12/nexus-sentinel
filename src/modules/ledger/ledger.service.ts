import { Injectable } from '@nestjs/common';

import type { ReasonCode } from '../../common/constants/enums';
import { HTTP_BAD_REQUEST } from '../../common/constants/protocol';
import type {
  LedgerApplyInput,
  LedgerPrecheckResult,
  LedgerServiceContract,
} from '../../common/contracts';
import { ApiError } from '../../common/filters/api-exception.filter';
import {
  isMoneyInEvent,
  isMoneyOutEvent,
  type Event,
  type MoneyInEvent,
  type MoneyOutEvent,
} from '../../common/types/event.types';
import {
  ACK_RESPONSE,
  type Action,
  type DecideResponse,
} from '../../common/types/response.types';
import type {
  AccountState,
  SessionSnapshot,
  SessionState,
} from '../../common/types/session.types';
import { dhakaHourBucket, parseTimestamp } from '../../common/utils/time';
import { findEventInHistoryBySeq } from '../../infrastructure/storage/session.store';

/**
 * Ledger — the sole owner of financial mutation (Problem Statement §10).
 *
 * Pipeline (PS §10.2): money-in credit → frozen → insufficient funds → rules
 * (evaluated by Decide) → hold capacity → freeze → apply. `precheck` covers
 * the early exits; `apply` performs steps 5–7 (capacity override, freeze,
 * mutation) exactly once. Decide must NOT apply the capacity override itself.
 *
 * All arithmetic is on JavaScript numbers holding whole Taka; every result is
 * checked with `Number.isSafeInteger` (no bitwise ops, no rounding).
 */
@Injectable()
export class LedgerService implements LedgerServiceContract {
  precheck(event: Event, state: SessionSnapshot): LedgerPrecheckResult {
    if (event.type === 'ANALYST_VERDICT') {
      return { kind: 'VERDICT' };
    }

    if (isMoneyInEvent(event)) {
      return { kind: 'MONEY_IN' };
    }

    if (!isMoneyOutEvent(event)) {
      return { kind: 'NON_MONEY' };
    }

    const account = state.accounts.get(event.account_id);
    if (!account) {
      throw unknownAccount(event.account_id);
    }

    if (event.type === 'TRANSFER' && event.rail === 'INTERNAL') {
      if (!state.accounts.has(event.counterparty.account_id)) {
        throw unknownAccount(event.counterparty.account_id);
      }
    }

    if (account.frozen) {
      return { kind: 'ACCOUNT_FROZEN' };
    }

    if (account.balance < event.amount) {
      return { kind: 'INSUFFICIENT_FUNDS' };
    }

    return { kind: 'EVALUATE' };
  }

  apply(
    event: Event,
    outcome: LedgerApplyInput,
    state: SessionState,
  ): DecideResponse {
    if (isMoneyInEvent(event)) {
      return this.applyMoneyIn(event, state);
    }

    if (isMoneyOutEvent(event)) {
      return this.applyMoneyOut(event, outcome, state);
    }

    throw new Error(`Ledger.apply does not handle ${event.type} events.`);
  }

  verdict(event: Event, state: SessionState): DecideResponse {
    if (event.type !== 'ANALYST_VERDICT') {
      throw new Error('Ledger.verdict only handles ANALYST_VERDICT events.');
    }

    const hold = state.holds.get(event.ref_seq);

    // Only an OPEN hold has a financial effect; a resolved hold never repeats.
    if (hold && hold.status === 'OPEN') {
      const sender = requireAccount(state, hold.account_id);

      if (event.verdict === 'FRAUD') {
        sender.balance = safeSum(sender.balance, hold.amount);
        hold.status = 'RELEASED';
      } else {
        // LEGIT: the reservation becomes the debit; no second debit.
        const receiver =
          hold.counterparty_account_id !== null
            ? state.accounts.get(hold.counterparty_account_id)
            : undefined;
        const receiverBalance = receiver
          ? safeSum(receiver.balance, hold.amount)
          : null;

        hold.status = 'CAPTURED';
        if (receiver && receiverBalance !== null) {
          receiver.balance = receiverBalance;
        }
      }
    }

    // FRAUD on any previously processed TRANSFER confirms its payee,
    // whatever the original decision. The Set makes repeats idempotent.
    if (event.verdict === 'FRAUD') {
      const referenced = findEventInHistoryBySeq(state.history, event.ref_seq);
      if (referenced && referenced.type === 'TRANSFER') {
        state.fraud_payees.add(referenced.counterparty.account_id);
      }
    }

    return {
      ...ACK_RESPONSE,
      reason_codes: [...ACK_RESPONSE.reason_codes],
      matched_rules: [],
      actions: [],
    };
  }

  private applyMoneyIn(event: MoneyInEvent, state: SessionState): DecideResponse {
    assertAmount(event.amount);
    const account = requireAccount(state, event.account_id);

    // Money in is credited even into a frozen account; no rules run.
    const next = safeSum(account.balance, event.amount);
    account.balance = next;

    return {
      decision: 'APPROVE',
      reason_codes: ['NONE'],
      matched_rules: [],
      actions: [],
      balance_after: next,
      explanation: `APPROVE: credited ${event.amount} to ${account.account_id}.`,
    };
  }

  private applyMoneyOut(
    event: MoneyOutEvent,
    outcome: LedgerApplyInput,
    state: SessionState,
  ): DecideResponse {
    assertAmount(event.amount);

    if (outcome.decision === 'ACK') {
      throw new Error('A money-out event cannot be acknowledged with ACK.');
    }

    const sender = requireAccount(state, event.account_id);
    let decision = outcome.decision;
    let reasonCodes: ReasonCode[] = [...outcome.reason_codes];

    // Receiver for INTERNAL transfers must exist (checked before mutating).
    const receiver =
      event.type === 'TRANSFER' && event.rail === 'INTERNAL'
        ? requireAccount(state, event.counterparty.account_id)
        : undefined;

    if (decision !== 'DECLINE') {
      if (sender.frozen) {
        throw new Error(
          'Ledger invariant: APPROVE/HOLD on a frozen account (precheck skipped).',
        );
      }
      if (sender.balance < event.amount) {
        throw new Error(
          'Ledger invariant: APPROVE/HOLD above available balance (precheck skipped).',
        );
      }
    }

    // Step 5: hold-capacity override, by Dhaka clock hour of the event ts.
    const epoch = parseTimestamp(event.ts);
    if (epoch === null) {
      throw new ApiError('INVALID_FIELD', HTTP_BAD_REQUEST, 'Invalid ts');
    }
    const bucket = dhakaHourBucket(epoch);
    const used = state.hold_counts.get(bucket) ?? 0;

    if (decision === 'HOLD' && used >= state.config.hold_capacity_per_hour) {
      decision = 'APPROVE';
      reasonCodes = ['HOLD_CAPACITY_EXCEEDED'];
    }

    // Step 6: freeze only when the final decision is DECLINE.
    const freeze = decision === 'DECLINE' && outcome.freeze;
    const actions: Action[] = freeze
      ? [{ type: 'FREEZE', account_id: sender.account_id }]
      : [];

    // Step 7: compute every new value first, then mutate (atomic).
    let senderBalance = sender.balance;
    let receiverBalance: number | null = null;

    if (decision === 'APPROVE') {
      senderBalance = safeSum(sender.balance, -event.amount);
      if (receiver) {
        receiverBalance = safeSum(
          receiver === sender ? senderBalance : receiver.balance,
          event.amount,
        );
      }
    } else if (decision === 'HOLD') {
      senderBalance = safeSum(sender.balance, -event.amount);
    }

    sender.balance = senderBalance;
    if (receiver && receiverBalance !== null) {
      receiver.balance = receiverBalance;
    }

    if (decision === 'HOLD') {
      state.holds.set(event.seq, {
        seq: event.seq,
        account_id: sender.account_id,
        amount: event.amount,
        hour_bucket: bucket,
        rail: event.type === 'TRANSFER' ? event.rail : null,
        counterparty_account_id: receiver ? receiver.account_id : null,
        status: 'OPEN',
      });
      state.hold_counts.set(bucket, used + 1);
    }

    if (freeze) {
      sender.frozen = true;
    }

    const response: DecideResponse = {
      decision,
      reason_codes: reasonCodes,
      matched_rules: [...outcome.matched_rules],
      actions,
      balance_after: sender.balance,
      explanation:
        outcome.explanation ??
        `${decision} (${reasonCodes.join(', ')}); matched rules: ${
          outcome.matched_rules.length > 0
            ? outcome.matched_rules.join(', ')
            : 'none'
        }.`,
    };

    if (outcome.facts !== undefined) {
      response.facts = outcome.facts;
    }

    return response;
  }
}

function unknownAccount(accountId: string): ApiError {
  return new ApiError(
    'UNKNOWN_ACCOUNT',
    HTTP_BAD_REQUEST,
    `Unknown account: ${accountId}`,
  );
}

function requireAccount(state: SessionState, accountId: string): AccountState {
  const account = state.accounts.get(accountId);
  if (!account) {
    throw unknownAccount(accountId);
  }
  return account;
}

function assertAmount(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new ApiError('INVALID_FIELD', HTTP_BAD_REQUEST, 'Invalid amount');
  }
}

/** Integer addition that refuses to leave the safe-integer range. */
function safeSum(left: number, right: number): number {
  const sum = left + right;
  if (!Number.isSafeInteger(sum)) {
    throw new Error('Ledger arithmetic left the safe integer range.');
  }
  return sum;
}
