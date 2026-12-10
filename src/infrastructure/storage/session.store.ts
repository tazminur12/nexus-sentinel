import type { Event, SessionConfig } from '../../common/types/event.types';
import type { CompiledRuleset } from '../../common/types/rule.types';
import type {
  AccountState,
  CachedResponse,
  HoldRecord,
  PendingDelivery,
  SessionSnapshot,
  SessionState,
} from '../../common/types/session.types';

/**
 * Factory and isolation helpers for session-local in-memory state.
 *
 * One {@link SessionState} is one simulated night. Nights are fully isolated
 * (Problem Statement §5). The registry lives in {@link StorageService}.
 */

function throwReadonlyMutation(): never {
  throw new TypeError('Cannot mutate a read-only SessionSnapshot collection.');
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }

  if (value instanceof Map || value instanceof Set) {
    return value;
  }

  Object.freeze(value);

  for (const key of Object.keys(value)) {
    const prop = (value as Record<string, unknown>)[key];
    if (prop !== null && typeof prop === 'object') {
      deepFreeze(prop);
    }
  }

  return value;
}

function freezeReadonlyMap<K, V>(entries: Iterable<[K, V]>): ReadonlyMap<K, V> {
  const map = new Map<K, V>(entries);

  Object.defineProperties(map, {
    set: { value: throwReadonlyMutation, writable: false, configurable: false },
    delete: {
      value: throwReadonlyMutation,
      writable: false,
      configurable: false,
    },
    clear: {
      value: throwReadonlyMutation,
      writable: false,
      configurable: false,
    },
  });

  return Object.freeze(map);
}

function freezeReadonlySet<T>(values: Iterable<T>): ReadonlySet<T> {
  const set = new Set<T>(values);

  Object.defineProperties(set, {
    add: { value: throwReadonlyMutation, writable: false, configurable: false },
    delete: {
      value: throwReadonlyMutation,
      writable: false,
      configurable: false,
    },
    clear: {
      value: throwReadonlyMutation,
      writable: false,
      configurable: false,
    },
  });

  return Object.freeze(set);
}

/** Deep-clone and recursively freeze a plain JSON-serialisable value. */
export function freezeClone<T>(value: T): T {
  return deepFreeze(structuredClone(value));
}

/** Deep-clone a {@link SessionConfig} so caller mutations cannot leak in. */
export function cloneSessionConfig(config: SessionConfig): SessionConfig {
  return {
    night_start: config.night_start,
    night_end: config.night_end,
    hold_capacity_per_hour: config.hold_capacity_per_hour,
    gap_timeout_ms: config.gap_timeout_ms,
    accounts: config.accounts.map((account) => ({
      account_id: account.account_id,
      customer_id: account.customer_id,
      balance: account.balance,
    })),
    rules: {
      version: config.rules.version,
      default: {
        decision: config.rules.default.decision,
        reason: config.rules.default.reason,
      },
      rules: config.rules.rules.map((rule) => ({
        id: rule.id,
        priority: rule.priority,
        enabled: rule.enabled,
        text: rule.text,
      })),
    },
  };
}

/**
 * Fallback compiled ruleset for failed `SESSION_START` compilation (RL §1.8).
 *
 * When `SESSION_START` compilation fails, the night exists with its config and
 * accounts but no rules: every event reaching the engine receives the ruleset's
 * `default` outcome.
 */
export function createFallbackRuleset(config: SessionConfig): CompiledRuleset {
  return deepFreeze({
    version: config.rules.version,
    default: {
      decision: config.rules.default.decision,
      reason: config.rules.default.reason,
    },
    rules: [],
  });
}

/** Build opening account balances and empty night structures from config. */
export function createSessionState(
  sessionId: string,
  config: SessionConfig,
): SessionState {
  const clonedConfig = deepFreeze(cloneSessionConfig(config));
  const accounts = new Map<string, AccountState>(
    clonedConfig.accounts.map((account) => [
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
    config: clonedConfig,
    accounts,
    compiled_rules: null,
    history: [],
    next_expected_seq: 1,
    abandoned_seqs: new Set<number>(),
    responses: new Map<number, CachedResponse>(),
    pending: new Map<number, PendingDelivery>(),
    holds: new Map<number, HoldRecord>(),
    hold_counts: new Map<string, number>(),
    fraud_payees: new Set<string>(),
    ended: false,
  };
}

/**
 * Point-in-time read-only view for features and rules.
 *
 * Copies and freezes collections so neither features/rules nor subsequent
 * mutations to {@link SessionState} can leak across boundaries.
 */
export function toSessionSnapshot(state: SessionState): SessionSnapshot {
  return Object.freeze({
    session_id: state.session_id,
    config: Object.isFrozen(state.config)
      ? state.config
      : deepFreeze(cloneSessionConfig(state.config)),
    accounts: freezeReadonlyMap(
      Array.from(state.accounts.entries(), ([id, acc]) => [
        id,
        Object.freeze({ ...acc }),
      ]),
    ),
    compiled_rules:
      state.compiled_rules === null
        ? null
        : Object.isFrozen(state.compiled_rules)
          ? state.compiled_rules
          : deepFreeze(structuredClone(state.compiled_rules)),
    history: Object.freeze(
      state.history.map((event) =>
        Object.isFrozen(event) ? event : deepFreeze(structuredClone(event)),
      ),
    ),
    holds: freezeReadonlyMap(
      Array.from(state.holds.entries(), ([seq, hold]) => [
        seq,
        Object.freeze({ ...hold }),
      ]),
    ),
    fraud_payees: freezeReadonlySet(state.fraud_payees),
    next_expected_seq: state.next_expected_seq,
    ended: state.ended,
  });
}

/** Binary search over ascending-`seq` event history. */
export function findEventInHistoryBySeq(
  history: readonly Event[],
  seq: number,
): Event | undefined {
  let low = 0;
  let high = history.length - 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const midSeq = history[mid].seq;

    if (midSeq === seq) {
      return history[mid];
    }

    if (midSeq < seq) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return undefined;
}
