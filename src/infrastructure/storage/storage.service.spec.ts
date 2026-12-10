import type { Event, SessionConfig } from '../../common/types/event.types';
import type { CompiledRuleset } from '../../common/types/rule.types';
import {
  createFallbackRuleset,
  createSessionState,
  findEventInHistoryBySeq,
  toSessionSnapshot,
} from './session.store';
import { StorageService } from './storage.service';

function makeConfig(overrides: Partial<SessionConfig> = {}): SessionConfig {
  return {
    night_start: '2026-12-10T22:30:00+06:00',
    night_end: '2026-12-11T04:00:00+06:00',
    hold_capacity_per_hour: 5,
    gap_timeout_ms: 1500,
    accounts: [
      { account_id: 'A-101', customer_id: 'C-101', balance: 80_000 },
      { account_id: 'A-102', customer_id: 'C-102', balance: 5_000_000_000_000 },
    ],
    rules: {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R-01',
          priority: 10,
          enabled: true,
          text: 'If amount is more than 100000 Taka, hold it as account takeover, and keep checking the rest.',
        },
      ],
    },
    ...overrides,
  };
}

function makeSessionStartEvent(sessionId: string, seq: number): Event {
  return {
    session_id: sessionId,
    seq,
    type: 'SESSION_START',
    ts: '2026-12-10T22:30:00+06:00',
    received_at: '2026-12-10T22:30:00+06:00',
    config: makeConfig(),
  };
}

function makeLoginEvent(sessionId: string, seq: number): Event {
  return {
    session_id: sessionId,
    seq,
    type: 'LOGIN',
    ts: `2026-12-10T22:3${seq}:00+06:00`,
    received_at: `2026-12-10T22:3${seq}:01+06:00`,
    customer: {
      id: 'C-101',
      segment: 'SALARIED',
      age_band: '26-35',
      account_age_days: 365,
      last_active_days: 1,
      avg_monthly_out: 30_000,
      home_geo: 'Dhaka',
    },
    device_id: 'D-1',
    geo: 'Dhaka',
    success: true,
  };
}

describe('StorageService & session.store', () => {
  describe('createSessionState', () => {
    it('initializes all 13 required session fields and large safe integer balances', () => {
      const config = makeConfig();
      const state = createSessionState('S-001', config);

      expect(state.session_id).toBe('S-001');
      expect(state.config).toEqual(config);
      expect(state.accounts.size).toBe(2);
      expect(state.accounts.get('A-101')).toEqual({
        account_id: 'A-101',
        customer_id: 'C-101',
        balance: 80_000,
        frozen: false,
      });
      expect(state.accounts.get('A-102')?.balance).toBe(5_000_000_000_000);
      expect(state.compiled_rules).toBeNull();
      expect(state.history).toEqual([]);
      expect(state.next_expected_seq).toBe(1);
      expect(state.abandoned_seqs.size).toBe(0);
      expect(state.responses.size).toBe(0);
      expect(state.pending.size).toBe(0);
      expect(state.holds.size).toBe(0);
      expect(state.hold_counts.size).toBe(0);
      expect(state.fraud_payees.size).toBe(0);
      expect(state.ended).toBe(false);
    });

    it('isolates stored config from caller mutations', () => {
      const config = makeConfig();
      const state = createSessionState('S-002', config);

      config.gap_timeout_ms = 9999;
      config.accounts[0].balance = 0;
      config.accounts.push({
        account_id: 'A-999',
        customer_id: 'C-999',
        balance: 1,
      });
      config.rules.version = 'MUTATED';
      config.rules.default.decision = 'DECLINE';
      config.rules.rules[0].text = 'mutated';

      expect(state.config.gap_timeout_ms).toBe(1500);
      expect(state.accounts.size).toBe(2);
      expect(state.accounts.get('A-101')?.balance).toBe(80_000);
      expect(state.config.rules.version).toBe('R-1');
      expect(state.config.rules.default.decision).toBe('APPROVE');
      expect(state.config.rules.rules[0].text).not.toBe('mutated');
    });
  });

  describe('createFallbackRuleset', () => {
    it('creates a default-only ruleset preserving version and default outcome', () => {
      const config = makeConfig({
        rules: {
          version: 'R-fail',
          default: { decision: 'HOLD', reason: 'ACCOUNT_TAKEOVER' },
          rules: [
            { id: 'R-1', priority: 1, enabled: true, text: 'Broken rule text' },
          ],
        },
      });

      const fallback = createFallbackRuleset(config);
      config.rules.default.decision = 'DECLINE';

      expect(fallback).toEqual({
        version: 'R-fail',
        default: { decision: 'HOLD', reason: 'ACCOUNT_TAKEOVER' },
        rules: [],
      });
      expect(Object.isFrozen(fallback)).toBe(true);
    });
  });

  describe('toSessionSnapshot', () => {
    it('provides point-in-time isolation and runtime immutability', () => {
      const state = createSessionState('S-snap', makeConfig());
      const compiled: CompiledRuleset = {
        version: 'R-1',
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [],
      };
      state.compiled_rules = compiled;
      state.history.push(makeSessionStartEvent('S-snap', 1));
      state.holds.set(2, {
        seq: 2,
        account_id: 'A-101',
        amount: 5000,
        hour_bucket: '2026-12-10T22',
        rail: 'NPSB',
        counterparty_account_id: 'X-1',
        status: 'OPEN',
      });
      state.fraud_payees.add('X-FRAUD');

      const snapshot = toSessionSnapshot(state);

      // Mutate underlying state after snapshot capture
      state.accounts.get('A-101')!.balance = 1000;
      state.accounts.get('A-101')!.frozen = true;
      state.history.push(makeLoginEvent('S-snap', 2));
      state.holds.get(2)!.status = 'RELEASED';
      state.fraud_payees.add('X-LATER');
      state.next_expected_seq = 9;
      state.ended = true;

      expect(snapshot.accounts.get('A-101')?.balance).toBe(80_000);
      expect(snapshot.accounts.get('A-101')?.frozen).toBe(false);
      expect(snapshot.history).toHaveLength(1);
      expect(snapshot.holds.get(2)?.status).toBe('OPEN');
      expect(snapshot.fraud_payees.has('X-LATER')).toBe(false);
      expect(snapshot.next_expected_seq).toBe(1);
      expect(snapshot.ended).toBe(false);

      // Runtime mutation on snapshot collections/entries throws TypeError
      expect(() => {
        (snapshot.accounts as Map<string, unknown>).set('A-X', {});
      }).toThrow(TypeError);
      expect(() => {
        (snapshot.accounts as Map<string, unknown>).delete('A-101');
      }).toThrow(TypeError);
      expect(() => {
        (snapshot.holds as Map<number, unknown>).clear();
      }).toThrow(TypeError);
      expect(() => {
        (snapshot.fraud_payees as Set<string>).add('X-BAD');
      }).toThrow(TypeError);
      expect(() => {
        (snapshot.history as Event[]).push(makeLoginEvent('S-snap', 3));
      }).toThrow(TypeError);
      expect(() => {
        (snapshot.accounts.get('A-101') as { balance: number }).balance = 0;
      }).toThrow(TypeError);
      expect(() => {
        (snapshot.config as { gap_timeout_ms: number }).gap_timeout_ms = 1;
      }).toThrow(TypeError);
    });
  });

  describe('findEventInHistoryBySeq', () => {
    it('finds first, middle, last, and returns undefined for absent seq', () => {
      const history: Event[] = [
        makeSessionStartEvent('S-bin', 1),
        makeLoginEvent('S-bin', 2),
        makeLoginEvent('S-bin', 4),
        makeLoginEvent('S-bin', 7),
      ];

      expect(findEventInHistoryBySeq(history, 1)?.seq).toBe(1);
      expect(findEventInHistoryBySeq(history, 4)?.seq).toBe(4);
      expect(findEventInHistoryBySeq(history, 7)?.seq).toBe(7);
      expect(findEventInHistoryBySeq(history, 3)).toBeUndefined();
      expect(findEventInHistoryBySeq([], 1)).toBeUndefined();
    });
  });

  describe('StorageService', () => {
    let storage: StorageService;

    beforeEach(() => {
      storage = new StorageService();
    });

    it('creates, retrieves, checks existence, lists keys, and removes sessions', () => {
      const state = createSessionState('S-A', makeConfig());

      expect(storage.has('S-A')).toBe(false);
      expect(storage.get('S-A')).toBeUndefined();
      expect(storage.size).toBe(0);

      expect(storage.create('S-A', state)).toBe(state);
      expect(storage.has('S-A')).toBe(true);
      expect(storage.get('S-A')).toBe(state);
      expect(storage.size).toBe(1);
      expect(storage.keys()).toEqual(['S-A']);

      storage.remove('S-A');
      expect(storage.has('S-A')).toBe(false);
      expect(storage.size).toBe(0);
    });

    it('rejects duplicate session ids without overwriting existing state', () => {
      const first = createSessionState('S-DUP', makeConfig());
      first.next_expected_seq = 5;
      storage.create('S-DUP', first);

      const second = createSessionState(
        'S-DUP',
        makeConfig({ gap_timeout_ms: 9000 }),
      );

      expect(() => storage.create('S-DUP', second)).toThrow(
        'Session already exists: S-DUP',
      );
      expect(storage.get('S-DUP')).toBe(first);
      expect(storage.get('S-DUP')?.next_expected_seq).toBe(5);
    });

    it('rejects empty sessionId or mismatched SessionState.session_id', () => {
      const state = createSessionState('S-REAL', makeConfig());

      expect(() => storage.create('', state)).toThrow(
        'Session id must be non-empty',
      );
      expect(() => storage.create('S-OTHER', state)).toThrow(
        'Session id mismatch',
      );
    });

    it('keeps multiple sessions and separate StorageService instances completely isolated', () => {
      const otherStorage = new StorageService();
      const s1 = createSessionState('S-1', makeConfig({ gap_timeout_ms: 1100 }));
      const s2 = createSessionState('S-2', makeConfig({ gap_timeout_ms: 2200 }));
      const s1Other = createSessionState(
        'S-1',
        makeConfig({ gap_timeout_ms: 3300 }),
      );

      storage.create('S-1', s1);
      storage.create('S-2', s2);
      otherStorage.create('S-1', s1Other);

      s1.accounts.get('A-101')!.balance = 1234;
      s1.fraud_payees.add('X-BAD');

      expect(s2.accounts.get('A-101')?.balance).toBe(80_000);
      expect(s2.fraud_payees.size).toBe(0);
      expect(s2.config.gap_timeout_ms).toBe(2200);
      expect(otherStorage.get('S-1')?.config.gap_timeout_ms).toBe(3300);
      expect(otherStorage.get('S-1')?.accounts.get('A-101')?.balance).toBe(
        80_000,
      );
    });
  });
});
