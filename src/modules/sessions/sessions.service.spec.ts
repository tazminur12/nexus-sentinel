import { Test } from '@nestjs/testing';

import { ApiError } from '../../common/filters/api-exception.filter';
import type { Event, SessionConfig } from '../../common/types/event.types';
import type { CompiledRuleset } from '../../common/types/rule.types';
import { StorageModule } from '../../infrastructure/storage/storage.module';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { SessionsModule } from './sessions.module';
import { SessionsService } from './sessions.service';

function makeConfig(overrides: Partial<SessionConfig> = {}): SessionConfig {
  return {
    night_start: '2026-12-10T22:30:00+06:00',
    night_end: '2026-12-11T04:00:00+06:00',
    hold_capacity_per_hour: 5,
    gap_timeout_ms: 1500,
    accounts: [
      { account_id: 'A-113', customer_id: 'C-113', balance: 80_000 },
      { account_id: 'A-200', customer_id: 'C-200', balance: 4_500_000_000_000 },
    ],
    rules: {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R-ATO-02',
          priority: 10,
          enabled: true,
          text: 'If SIM swap was 60 minutes ago or less, decline as account takeover and keep checking the rest.',
        },
      ],
    },
    ...overrides,
  };
}

function makeCompiledRuleset(version: string): CompiledRuleset {
  return {
    version,
    default: { decision: 'APPROVE', reason: 'NONE' },
    rules: [
      {
        id: 'R-ATO-02',
        priority: 10,
        enabled: true,
        when: { fact: 'f.mins_since_sim_swap', op: 'lte', value: 60 },
        // oxlint-disable-next-line unicorn/no-thenable
        then: {
          decision: 'DECLINE',
          reason: 'ACCOUNT_TAKEOVER',
          freeze: true,
        },
        stop: true,
      },
    ],
  };
}

function makeCustomer(id: string) {
  return {
    id,
    segment: 'SALARIED' as const,
    age_band: '26-35' as const,
    account_age_days: 1000,
    last_active_days: 1,
    avg_monthly_out: 30_000,
    home_geo: 'Rajshahi',
  };
}

function makeSessionStart(
  sessionId: string,
  seq = 1,
  config = makeConfig(),
): Event {
  return {
    session_id: sessionId,
    seq,
    type: 'SESSION_START',
    ts: '2026-12-10T22:30:00+06:00',
    received_at: '2026-12-10T22:30:00+06:00',
    config,
  };
}

function makeLogin(sessionId: string, seq: number, success = false): Event {
  return {
    session_id: sessionId,
    seq,
    type: 'LOGIN',
    ts: `2026-12-10T22:3${seq}:00+06:00`,
    received_at: `2026-12-10T22:3${seq}:01+06:00`,
    customer: makeCustomer('C-113'),
    device_id: 'D-ff02',
    geo: 'Dhaka',
    success,
  };
}

function makeTransfer(sessionId: string, seq: number, amount = 15_000): Event {
  return {
    session_id: sessionId,
    seq,
    type: 'TRANSFER',
    ts: '2026-12-10T23:20:00+06:00',
    received_at: '2026-12-10T23:20:03+06:00',
    customer: makeCustomer('C-113'),
    account_id: 'A-113',
    amount,
    rail: 'NPSB',
    device_id: 'D-ff02',
    geo: 'Dhaka',
    counterparty: {
      account_id: 'X-771',
      bank: 'Eastern Bank',
      name: 'Rakib Traders',
      first_seen: null,
    },
    memo: 'invest bonus',
  };
}

describe('SessionsService', () => {
  let sessions: SessionsService;
  let storage: StorageService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [StorageModule, SessionsModule],
    }).compile();

    sessions = moduleRef.get(SessionsService);
    storage = moduleRef.get(StorageService);
  });

  describe('NestJS DI wiring and session initialization', () => {
    it('shares StorageService singleton and initializes state from SESSION_START config', () => {
      const config = makeConfig();
      const created = sessions.create('S-014', config);

      expect(sessions.has('S-014')).toBe(true);
      expect(storage.has('S-014')).toBe(true);
      expect(sessions.get('S-014')).toBe(created);
      expect(created.session_id).toBe('S-014');
      expect(created.config).toEqual(config);
      expect(created.next_expected_seq).toBe(1);
      expect(created.compiled_rules).toBeNull();
      expect(created.ended).toBe(false);
    });

    it('rejects empty session id with ApiError INVALID_FIELD 400', () => {
      expect(() => sessions.create('', makeConfig())).toThrow(ApiError);
      try {
        sessions.create('', makeConfig());
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).code).toBe('INVALID_FIELD');
        expect((err as ApiError).getStatus()).toBe(400);
      }
    });
  });

  describe('account lookup', () => {
    it('resolves accounts by account_id and customer_id with read-only copies', () => {
      sessions.create('S-ACC', makeConfig());

      expect(sessions.hasAccount('S-ACC', 'A-113')).toBe(true);
      expect(sessions.hasAccount('S-ACC', 'A-MISSING')).toBe(false);
      expect(sessions.hasAccount('S-UNKNOWN', 'A-113')).toBe(false);

      const acc = sessions.getAccount('S-ACC', 'A-113');
      expect(acc).toEqual({
        account_id: 'A-113',
        customer_id: 'C-113',
        balance: 80_000,
        frozen: false,
      });

      const byCustomer = sessions.getAccountByCustomerId('S-ACC', 'C-200');
      expect(byCustomer).toEqual({
        account_id: 'A-200',
        customer_id: 'C-200',
        balance: 4_500_000_000_000,
        frozen: false,
      });

      expect(sessions.getAccountByCustomerId('S-ACC', 'C-NONE')).toBeUndefined();
      expect(sessions.getAccount('S-UNKNOWN', 'A-113')).toBeUndefined();

      expect(() => {
        (acc as { balance: number }).balance = 0;
      }).toThrow(TypeError);
      expect(sessions.getAccount('S-ACC', 'A-113')?.balance).toBe(80_000);
    });
  });

  describe('independent sessions & configuration isolation', () => {
    it('isolates overlapping account ids, configs, rulesets, history, holds, and fraud payees', () => {
      const configA = makeConfig({
        gap_timeout_ms: 1500,
        hold_capacity_per_hour: 2,
        accounts: [{ account_id: 'A-113', customer_id: 'C-113', balance: 50_000 }],
      });
      const configB = makeConfig({
        gap_timeout_ms: 3000,
        hold_capacity_per_hour: 10,
        accounts: [{ account_id: 'A-113', customer_id: 'C-113', balance: 900_000 }],
      });

      const stateA = sessions.create('S-A', configA);
      const stateB = sessions.create('S-B', configB);

      // Mutate original config after creation
      configA.gap_timeout_ms = 1;
      configA.accounts[0].balance = 1;

      sessions.setCompiledRules('S-A', makeCompiledRuleset('R-A1'));
      sessions.setCompiledRules('S-B', makeCompiledRuleset('R-B1'));

      sessions.appendHistory('S-A', makeSessionStart('S-A', 1, configA));
      sessions.appendHistory('S-A', makeLogin('S-A', 2));

      stateA.holds.set(3, {
        seq: 3,
        account_id: 'A-113',
        amount: 10_000,
        hour_bucket: '2026-12-10T22',
        rail: 'NPSB',
        counterparty_account_id: 'X-1',
        status: 'OPEN',
      });
      stateA.hold_counts.set('2026-12-10T22', 1);
      stateA.fraud_payees.add('X-EVIL');
      stateA.responses.set(1, {
        status: 200,
        body: {
          decision: 'ACK',
          reason_codes: ['NONE'],
          matched_rules: [],
          actions: [],
        },
        payload_hash: 'hash-a-1',
      });

      expect(stateA.config.gap_timeout_ms).toBe(1500);
      expect(stateB.config.gap_timeout_ms).toBe(3000);
      expect(sessions.getAccount('S-A', 'A-113')?.balance).toBe(50_000);
      expect(sessions.getAccount('S-B', 'A-113')?.balance).toBe(900_000);
      expect(sessions.getActiveRulesetVersion('S-A')).toBe('R-A1');
      expect(sessions.getActiveRulesetVersion('S-B')).toBe('R-B1');
      expect(sessions.getHistory('S-A')).toHaveLength(2);
      expect(sessions.getHistory('S-B')).toHaveLength(0);
      expect(sessions.getHold('S-A', 3)?.amount).toBe(10_000);
      expect(sessions.getHold('S-B', 3)).toBeUndefined();
      expect(sessions.getHoldCount('S-A', '2026-12-10T22')).toBe(1);
      expect(sessions.getHoldCount('S-B', '2026-12-10T22')).toBe(0);
      expect(sessions.isConfirmedFraudPayee('S-A', 'X-EVIL')).toBe(true);
      expect(sessions.isConfirmedFraudPayee('S-B', 'X-EVIL')).toBe(false);
      expect(sessions.getCachedResponse('S-A', 1)?.payload_hash).toBe('hash-a-1');
      expect(sessions.getCachedResponse('S-B', 1)).toBeUndefined();
    });
  });

  describe('duplicate session behavior', () => {
    it('throws INVALID_FIELD 400 and preserves existing balances, history, and cached responses', () => {
      const state = sessions.create('S-DUP', makeConfig());
      state.responses.set(1, {
        status: 200,
        body: {
          decision: 'ACK',
          reason_codes: ['NONE'],
          matched_rules: [],
          actions: [],
        },
        payload_hash: 'h1',
      });
      sessions.appendHistory('S-DUP', makeSessionStart('S-DUP', 1));

      expect(() =>
        sessions.create(
          'S-DUP',
          makeConfig({
            accounts: [
              { account_id: 'A-113', customer_id: 'C-113', balance: 0 },
            ],
          }),
        ),
      ).toThrow(ApiError);

      expect(sessions.getAccount('S-DUP', 'A-113')?.balance).toBe(80_000);
      expect(sessions.getHistory('S-DUP')).toHaveLength(1);
      expect(sessions.getCachedResponse('S-DUP', 1)?.payload_hash).toBe('h1');
    });
  });

  describe('failed SESSION_START compilation & fallback ruleset (RL §1.8)', () => {
    it('keeps initialized accounts/config with compiled_rules=null and resolves default-only fallback', () => {
      const failConfig = makeConfig({
        rules: {
          version: 'R-broken',
          default: { decision: 'HOLD', reason: 'ACCOUNT_TAKEOVER' },
          rules: [
            {
              id: 'R-BAD',
              priority: 1,
              enabled: true,
              text: 'Unparseable rule text',
            },
          ],
        },
      });

      const state = sessions.create('S-FAIL-START', failConfig);
      state.responses.set(1, {
        status: 422,
        body: { error: 'COMPILATION_FAILED' },
        payload_hash: 'start-hash',
      });

      expect(state.compiled_rules).toBeNull();
      expect(sessions.getAccount('S-FAIL-START', 'A-113')?.balance).toBe(80_000);
      expect(sessions.getActiveRulesetVersion('S-FAIL-START')).toBe('R-broken');
      expect(sessions.getEffectiveRuleset('S-FAIL-START')).toEqual({
        version: 'R-broken',
        default: { decision: 'HOLD', reason: 'ACCOUNT_TAKEOVER' },
        rules: [],
      });
      expect(sessions.getCachedResponse('S-FAIL-START', 1)).toEqual({
        status: 422,
        body: { error: 'COMPILATION_FAILED' },
        payload_hash: 'start-hash',
      });

      // Subsequent successful RULES_UPDATE replaces fallback while keeping history
      sessions.appendHistory('S-FAIL-START', makeLogin('S-FAIL-START', 2));
      sessions.setCompiledRules('S-FAIL-START', makeCompiledRuleset('R-2'));

      expect(sessions.getEffectiveRuleset('S-FAIL-START')?.version).toBe('R-2');
      expect(sessions.getEffectiveRuleset('S-FAIL-START')?.rules).toHaveLength(1);
      expect(sessions.getHistory('S-FAIL-START')).toHaveLength(1);
    });
  });

  describe('ruleset replacement & history retention', () => {
    it('retains all pre-update history in seq order across RULES_UPDATE replacement', () => {
      sessions.create('S-UPD', makeConfig());
      sessions.setCompiledRules('S-UPD', makeCompiledRuleset('R-1'));

      sessions.appendHistory('S-UPD', makeSessionStart('S-UPD', 1));
      sessions.appendHistory('S-UPD', makeLogin('S-UPD', 2));
      sessions.appendHistory('S-UPD', makeLogin('S-UPD', 3));

      sessions.setCompiledRules('S-UPD', makeCompiledRuleset('R-2'));

      const history = sessions.getHistory('S-UPD');
      expect(history?.map((e) => e.seq)).toEqual([1, 2, 3]);
      expect(sessions.getActiveRulesetVersion('S-UPD')).toBe('R-2');
      expect(sessions.snapshot('S-UPD')?.compiled_rules?.version).toBe('R-2');
    });

    it('throws UNKNOWN_SESSION when replacing rules on an unknown session', () => {
      expect(() =>
        sessions.setCompiledRules('S-NONE', makeCompiledRuleset('R-1')),
      ).toThrow(ApiError);
    });
  });

  describe('history requirements & analyst verdict transaction lookup', () => {
    it('preserves seq ordering, ignores duplicates/abandoned seqs, and rejects out-of-order appends', () => {
      const state = sessions.create('S-HIST', makeConfig());
      state.abandoned_seqs.add(3);

      const ev1 = makeSessionStart('S-HIST', 1);
      const ev2 = makeLogin('S-HIST', 2);
      const ev3 = makeLogin('S-HIST', 3);
      const ev4 = makeTransfer('S-HIST', 4, 25_000);

      expect(sessions.appendHistory('S-HIST', ev1)).toBe(true);
      expect(sessions.appendHistory('S-HIST', ev2)).toBe(true);
      // Duplicate seq is ignored
      expect(sessions.appendHistory('S-HIST', ev2)).toBe(false);
      // Abandoned/lost seq is ignored
      expect(sessions.appendHistory('S-HIST', ev3)).toBe(false);
      expect(sessions.appendHistory('S-HIST', ev4)).toBe(true);

      // Mutating caller object does not alter stored history
      (ev4 as { amount: number }).amount = 1;

      const history = sessions.getHistory('S-HIST')!;
      expect(history.map((e) => e.seq)).toEqual([1, 2, 4]);
      expect(sessions.getEventBySeq('S-HIST', 4)).toMatchObject({
        seq: 4,
        type: 'TRANSFER',
        amount: 25_000,
      });
      expect(sessions.getEventBySeq('S-HIST', 3)).toBeUndefined();

      // Out-of-order seq < lastSeq throws
      expect(() =>
        sessions.appendHistory('S-HIST', makeLogin('S-HIST', 3)),
      ).not.toThrow(); // seq 3 is abandoned -> returns false
      expect(() =>
        sessions.appendHistory('S-HIST', makeLogin('S-HIST', 3.5)),
      ).toThrow('Out-of-order history append');

      // Cross-session event rejected
      expect(() =>
        sessions.appendHistory('S-HIST', makeLogin('S-OTHER', 5)),
      ).toThrow('Cannot append event for session');

      // Read-only history returned to feature engine
      expect(() => {
        (history as Event[]).push(makeLogin('S-HIST', 5));
      }).toThrow(TypeError);
    });
  });

  describe('session end lifecycle & non-eviction', () => {
    it('marks session ended without removing stored history or cached responses', () => {
      const state = sessions.create('S-END', makeConfig());
      sessions.appendHistory('S-END', makeSessionStart('S-END', 1));
      state.responses.set(1, {
        status: 200,
        body: {
          decision: 'ACK',
          reason_codes: ['NONE'],
          matched_rules: [],
          actions: [],
        },
        payload_hash: 'end-h1',
      });

      sessions.end('S-END');

      expect(sessions.has('S-END')).toBe(true);
      expect(sessions.snapshot('S-END')?.ended).toBe(true);
      expect(sessions.getHistory('S-END')).toHaveLength(1);
      expect(sessions.getCachedResponse('S-END', 1)?.payload_hash).toBe(
        'end-h1',
      );
    });

    it('throws UNKNOWN_SESSION when ending an unknown session', () => {
      expect(() => sessions.end('S-NOPE')).toThrow(ApiError);
    });
  });
});
