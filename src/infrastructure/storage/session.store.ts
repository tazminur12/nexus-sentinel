import type { SessionConfig } from '../../common/types/event.types';
import type { SessionSnapshot, SessionState } from '../../common/types/session.types';

/**
 * Factory helpers for session-local in-memory state.
 *
 * One {@link SessionState} is one simulated night. Nights are fully isolated
 * (Problem Statement §5). The registry lives in {@link StorageService}.
 */

/** Build opening account balances and empty night structures from config. */
export function createSessionState(
  sessionId: string,
  config: SessionConfig,
): SessionState {
  const accounts = new Map(
    config.accounts.map((account) => [
      account.account_id,
      {
        account_id: account.account_id,
        customer_id: account.customer_id,
        balance: account.balance,
        frozen: false,
      },
    ]),
  );

  return {
    session_id: sessionId,
    config,
    accounts,
    compiled_rules: null,
    history: [],
    next_expected_seq: 1,
    abandoned_seqs: new Set(),
    responses: new Map(),
    pending: new Map(),
    holds: new Map(),
    hold_counts: new Map(),
    fraud_payees: new Set(),
    ended: false,
  };
}

/** Read-only view for features and rules. Shares underlying collections. */
export function toSessionSnapshot(state: SessionState): SessionSnapshot {
  return {
    session_id: state.session_id,
    config: state.config,
    accounts: state.accounts,
    compiled_rules: state.compiled_rules,
    history: state.history,
    holds: state.holds,
    fraud_payees: state.fraud_payees,
    next_expected_seq: state.next_expected_seq,
    ended: state.ended,
  };
}
