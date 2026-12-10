import {
  AGE_BANDS,
  CUSTOMER_SEGMENTS,
  DECISIONS,
  MONEY_DECISIONS,
  RAILS,
  REASON_CODES,
  VERDICTS,
} from '../constants/enums';
import { EVENT_TYPES } from '../constants/event-types';
import { ACK_RESPONSE, ERROR_CODES } from './response.types';
import { COMPILER_SPEC_VERSION, RULE_OPERATORS } from './rule.types';
import { createSessionState } from '../../infrastructure/storage/session.store';
import type { SessionConfig } from './event.types';
import type { RawRuleset } from './rule.types';

describe('Phase 02 shared contracts', () => {
  it('lists every official event type', () => {
    expect(EVENT_TYPES).toHaveLength(15);
  });

  it('lists every graded error code', () => {
    expect(ERROR_CODES).toEqual([
      'MALFORMED_JSON',
      'MISSING_FIELD',
      'INVALID_FIELD',
      'UNKNOWN_TYPE',
      'UNKNOWN_SESSION',
      'UNKNOWN_ACCOUNT',
      'PAYLOAD_MISMATCH',
      'STALE_SEQ',
      'COMPILATION_FAILED',
    ]);
  });

  it('exposes closed enums used on the wire', () => {
    expect(DECISIONS).toContain('ACK');
    expect(MONEY_DECISIONS).not.toContain('ACK');
    expect(RAILS).toEqual(['NPSB', 'BEFTN', 'RTGS', 'INTERNAL']);
    expect(VERDICTS).toEqual(['FRAUD', 'LEGIT']);
    expect(CUSTOMER_SEGMENTS).toHaveLength(6);
    expect(AGE_BANDS).toContain('60+');
    expect(REASON_CODES).toContain('HOLD_CAPACITY_EXCEEDED');
    expect(RULE_OPERATORS).toContain('is_missing');
    expect(COMPILER_SPEC_VERSION).toBeTruthy();
  });

  it('defines the canonical non-money ACK', () => {
    expect(ACK_RESPONSE).toEqual({
      decision: 'ACK',
      reason_codes: ['NONE'],
      matched_rules: [],
      actions: [],
    });
  });

  it('creates session state with config.rules and opening balances', () => {
    const rules: RawRuleset = {
      version: 'R-test',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [],
    };
    const config: SessionConfig = {
      night_start: '2026-12-10T22:30:00+06:00',
      night_end: '2026-12-11T04:00:00+06:00',
      hold_capacity_per_hour: 5,
      gap_timeout_ms: 1500,
      accounts: [
        { account_id: 'A-1', customer_id: 'C-1', balance: 80000 },
      ],
      rules,
    };

    const state = createSessionState('S-test', config);

    expect(state.session_id).toBe('S-test');
    expect(state.config.rules.version).toBe('R-test');
    expect(state.accounts.get('A-1')?.balance).toBe(80000);
    expect(state.accounts.get('A-1')?.frozen).toBe(false);
    expect(state.compiled_rules).toBeNull();
    expect(state.next_expected_seq).toBe(1);
    expect(state.history).toEqual([]);
    expect(state.fraud_payees.size).toBe(0);
  });
});
