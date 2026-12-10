import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ApiError } from '../../common/filters/api-exception.filter';
import type { Event, SessionConfig } from '../../common/types/event.types';
import {
  createSessionState,
  toSessionSnapshot,
} from '../../infrastructure/storage/session.store';
import { ValidationService } from './validation.service';

const baseEnvelope = (type: string, seq = 2) => ({
  session_id: 'S-VAL',
  seq,
  type,
  ts: '2026-12-10T23:20:00+06:00',
  received_at: '2026-12-10T23:20:03+06:00',
});

const customer = () => ({
  id: 'C-113',
  segment: 'SALARIED',
  age_band: '26-35',
  account_age_days: 1460,
  last_active_days: 1,
  avg_monthly_out: 30_000,
  home_geo: 'Rajshahi',
});

const rawRuleset = () => ({
  version: 'R-1',
  default: { decision: 'APPROVE', reason: 'NONE' },
  rules: [
    {
      id: 'R-ATO-02',
      priority: 10,
      enabled: true,
      text: 'If SIM swap was 60 minutes ago or less, decline it as an account takeover, and keep checking the rest.',
    },
  ],
});

const sessionConfig = (): SessionConfig => ({
  night_start: '2026-12-10T22:30:00+06:00',
  night_end: '2026-12-11T04:00:00+06:00',
  hold_capacity_per_hour: 5,
  gap_timeout_ms: 1500,
  accounts: [
    { account_id: 'A-113', customer_id: 'C-113', balance: 80_000 },
    { account_id: 'A-200', customer_id: 'C-200', balance: 50_000 },
  ],
  rules: rawRuleset() as SessionConfig['rules'],
});

const validEvents: Record<string, Record<string, unknown>> = {
  SESSION_START: { ...baseEnvelope('SESSION_START', 1), config: sessionConfig() },
  SESSION_END: { ...baseEnvelope('SESSION_END', 15) },
  RULES_UPDATE: { ...baseEnvelope('RULES_UPDATE', 3), rules: rawRuleset() },
  ANALYST_VERDICT: {
    ...baseEnvelope('ANALYST_VERDICT', 4),
    ref_seq: 2,
    verdict: 'FRAUD',
  },
  BENEFICIARY_ADD: {
    ...baseEnvelope('BENEFICIARY_ADD', 5),
    customer: customer(),
    beneficiary: { account_id: 'X-771', bank: 'Eastern Bank', name: 'Rakib' },
  },
  BILL_PAY: {
    ...baseEnvelope('BILL_PAY', 6),
    customer: customer(),
    account_id: 'A-113',
    amount: 2500,
    biller_category: 'ELECTRICITY',
  },
  CARD_TXN: {
    ...baseEnvelope('CARD_TXN', 7),
    customer: customer(),
    account_id: 'A-113',
    amount: 5000,
    card_id: 'K-1',
    merchant: { id: 'M-1', category: 'GROCERY', country: 'BD' },
    entry_mode: 'ONLINE',
  },
  DEVICE_CHANGE: {
    ...baseEnvelope('DEVICE_CHANGE', 8),
    customer: customer(),
    old_device_id: 'D-1',
    new_device_id: 'D-2',
  },
  LOGIN: {
    ...baseEnvelope('LOGIN', 9),
    customer: customer(),
    device_id: 'D-1',
    geo: 'Dhaka',
    success: false,
  },
  MFS_CASHOUT: {
    ...baseEnvelope('MFS_CASHOUT', 10),
    customer: customer(),
    account_id: 'A-113',
    amount: 4000,
    agent_id: 'AG-1',
    geo: 'Dhaka',
    memo: 'cash',
  },
  PASSWORD_RESET: {
    ...baseEnvelope('PASSWORD_RESET', 11),
    customer: customer(),
    device_id: 'D-1',
    method: 'SMS_OTP',
  },
  REMITTANCE_IN: {
    ...baseEnvelope('REMITTANCE_IN', 12),
    customer: customer(),
    account_id: 'A-113',
    amount: 25_000,
    source_country: 'AE',
  },
  SALARY_CREDIT: {
    ...baseEnvelope('SALARY_CREDIT', 13),
    customer: customer(),
    account_id: 'A-113',
    amount: 50_000,
    source: 'ACME Corp',
  },
  SIM_SWAP: {
    ...baseEnvelope('SIM_SWAP', 14),
    customer: customer(),
  },
  TRANSFER: {
    ...baseEnvelope('TRANSFER', 16),
    customer: customer(),
    account_id: 'A-113',
    amount: 15_000,
    rail: 'NPSB',
    device_id: 'D-1',
    geo: 'Dhaka',
    counterparty: {
      account_id: 'X-771',
      bank: 'Eastern Bank',
      name: 'Rakib Traders',
      first_seen: null,
    },
    memo: 'invest bonus',
  },
};

function expectApiError(fn: () => unknown, code: string, status = 400): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(ApiError);
  expect((caught as ApiError).code).toBe(code);
  expect((caught as ApiError).getStatus()).toBe(status);
}

describe('ValidationService', () => {
  let validation: ValidationService;

  beforeEach(() => {
    validation = new ValidationService();
  });

  describe('validateStructure — all 15 official event types', () => {
    it.each(Object.entries(validEvents))(
      'accepts valid %s event',
      (_name, payload) => {
        const result = validation.validateStructure(structuredClone(payload));
        expect(result.type).toBe(payload['type']);
      },
    );

    it('preserves unlisted extra fields without stripping or mutating', () => {
      const payload = {
        ...structuredClone(validEvents['TRANSFER']),
        extra_root_flag: 'keep-me',
        customer: { ...customer(), extra_nested: 42 },
      };
      const result = validation.validateStructure(payload) as unknown as Record<
        string,
        unknown
      >;
      expect(result['extra_root_flag']).toBe('keep-me');
      expect((result['customer'] as Record<string, unknown>)['extra_nested']).toBe(
        42,
      );
    });

    it('accepts optional/nullable memo, nullable first_seen, zero values and >32-bit integers', () => {
      const noMemo = structuredClone(validEvents['TRANSFER']);
      delete noMemo['memo'];
      expect(validation.validateStructure(noMemo).type).toBe('TRANSFER');

      const nullMemo = {
        ...structuredClone(validEvents['MFS_CASHOUT']),
        memo: null,
      };
      expect(validation.validateStructure(nullMemo).type).toBe('MFS_CASHOUT');

      const emptyMemo = {
        ...structuredClone(validEvents['TRANSFER']),
        memo: '',
        amount: 5_000_000_000_000,
        customer: { ...customer(), avg_monthly_out: 0, account_age_days: 0 },
        counterparty: {
          account_id: 'X-1',
          bank: 'B',
          name: '',
          first_seen: '2026-11-30',
        },
      };
      expect(validation.validateStructure(emptyMemo).type).toBe('TRANSFER');

      const zeroConfig = {
        ...baseEnvelope('SESSION_START', 1),
        config: {
          ...sessionConfig(),
          hold_capacity_per_hour: 0,
          gap_timeout_ms: 0,
          accounts: [
            {
              account_id: 'A-1',
              customer_id: 'C-1',
              balance: 9_000_000_000_000,
            },
          ],
          rules: {
            version: 'R-0',
            default: { decision: 'APPROVE', reason: 'NONE' },
            rules: [{ id: 'R-NEG', priority: -5, enabled: false, text: '' }],
          },
        },
      };
      expect(validation.validateStructure(zeroConfig).type).toBe('SESSION_START');
    });
  });

  describe('validateStructure — error codes', () => {
    it.each([null, undefined, [], 'str', 123, true])(
      'rejects non-object JSON value (%p) with MALFORMED_JSON',
      (input) => {
        expectApiError(() => validation.validateStructure(input), 'MALFORMED_JSON');
      },
    );

    it('rejects unknown event type with UNKNOWN_TYPE', () => {
      expectApiError(
        () => validation.validateStructure({ ...baseEnvelope('WIRE_TXN') }),
        'UNKNOWN_TYPE',
      );
      expectApiError(
        () => validation.validateStructure({ ...baseEnvelope('transfer') }),
        'UNKNOWN_TYPE',
      );
    });

    it('rejects missing or null required fields with MISSING_FIELD', () => {
      const noType = { ...baseEnvelope('LOGIN') };
      delete (noType as Record<string, unknown>)['type'];
      expectApiError(() => validation.validateStructure(noType), 'MISSING_FIELD');

      expectApiError(
        () =>
          validation.validateStructure({ ...baseEnvelope('LOGIN'), type: null }),
        'MISSING_FIELD',
      );

      // Required top-level field absent
      const noAmount = structuredClone(validEvents['TRANSFER']);
      delete noAmount['amount'];
      expectApiError(() => validation.validateStructure(noAmount), 'MISSING_FIELD');

      // Required top-level field set to null
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            amount: null,
          }),
        'MISSING_FIELD',
      );

      // Required nested field absent (counterparty.first_seen key is required)
      const noFirstSeen = structuredClone(validEvents['TRANSFER']);
      delete (noFirstSeen['counterparty'] as Record<string, unknown>)['first_seen'];
      expectApiError(
        () => validation.validateStructure(noFirstSeen),
        'MISSING_FIELD',
      );

      // Required nested field null
      const nullHomeGeo = structuredClone(validEvents['LOGIN']);
      (nullHomeGeo['customer'] as Record<string, unknown>)['home_geo'] = null;
      expectApiError(
        () => validation.validateStructure(nullHomeGeo),
        'MISSING_FIELD',
      );
    });

    it('rejects wrong types (no coercion) and impossible values with INVALID_FIELD', () => {
      // No type coercion
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            amount: '15000',
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['LOGIN']),
            success: 'false',
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['LOGIN']),
            seq: '2',
          }),
        'INVALID_FIELD',
      );

      // Impossible amounts, seqs, enums
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            amount: 0,
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            amount: -100,
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            amount: 12.5,
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            amount: Number.MAX_SAFE_INTEGER + 100,
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            rail: 'SWIFT',
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            memo: 123,
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['ANALYST_VERDICT']),
            verdict: 'MAYBE',
          }),
        'INVALID_FIELD',
      );

      // Invalid timestamps and calendar dates (including Feb 30 rollover)
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['SESSION_END']),
            ts: 'not-a-timestamp',
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['SESSION_END']),
            ts: '2026-02-30T10:00:00+06:00',
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['SESSION_END']),
            received_at: '2026-12-10T10:00:00+25:00',
          }),
        'INVALID_FIELD',
      );
      expectApiError(
        () =>
          validation.validateStructure({
            ...structuredClone(validEvents['TRANSFER']),
            counterparty: {
              account_id: 'X-1',
              bank: 'B',
              name: 'N',
              first_seen: '2026-02-30',
            },
          }),
        'INVALID_FIELD',
      );
    });
  });

  describe('validateContext', () => {
    it('allows SESSION_START seq 1 with no session, rejects non-start with UNKNOWN_SESSION', () => {
      const start = validation.validateStructure(
        structuredClone(validEvents['SESSION_START']),
      );
      expect(() => validation.validateContext(start, null)).not.toThrow();

      const badStart = validation.validateStructure({
        ...structuredClone(validEvents['SESSION_START']),
        seq: 2,
      });
      expectApiError(
        () => validation.validateContext(badStart, null),
        'INVALID_FIELD',
      );

      const login = validation.validateStructure(
        structuredClone(validEvents['LOGIN']),
      );
      expectApiError(
        () => validation.validateContext(login, null),
        'UNKNOWN_SESSION',
      );
    });

    it('checks source and INTERNAL receiver accounts without mutating session snapshot', () => {
      const state = createSessionState('S-VAL', sessionConfig());
      const snap = toSessionSnapshot(state);

      // Valid external transfer (even out of order, seq 16)
      const extTr = validation.validateStructure(
        structuredClone(validEvents['TRANSFER']),
      );
      expect(() => validation.validateContext(extTr, snap)).not.toThrow();

      // Valid INTERNAL transfer
      const intTr = validation.validateStructure({
        ...structuredClone(validEvents['TRANSFER']),
        rail: 'INTERNAL',
        counterparty: {
          account_id: 'A-200',
          bank: 'Byte City Bank',
          name: 'Bob',
          first_seen: null,
        },
      });
      expect(() => validation.validateContext(intTr, snap)).not.toThrow();

      // Unknown source account
      const badSource = validation.validateStructure({
        ...structuredClone(validEvents['TRANSFER']),
        account_id: 'A-999',
      });
      expectApiError(
        () => validation.validateContext(badSource, snap),
        'UNKNOWN_ACCOUNT',
      );

      // Unknown INTERNAL receiver
      const badReceiver = validation.validateStructure({
        ...structuredClone(validEvents['TRANSFER']),
        rail: 'INTERNAL',
        counterparty: {
          account_id: 'A-999',
          bank: 'Byte City Bank',
          name: 'Ghost',
          first_seen: null,
        },
      });
      expectApiError(
        () => validation.validateContext(badReceiver, snap),
        'UNKNOWN_ACCOUNT',
      );

      // Unknown money-in account
      const badSalary = validation.validateStructure({
        ...structuredClone(validEvents['SALARY_CREDIT']),
        account_id: 'A-999',
      });
      expectApiError(
        () => validation.validateContext(badSalary, snap),
        'UNKNOWN_ACCOUNT',
      );

      // Duplicate SESSION_START seq 1 allowed through to sequencer
      const dupStart = validation.validateStructure(
        structuredClone(validEvents['SESSION_START']),
      );
      expect(() => validation.validateContext(dupStart, snap)).not.toThrow();

      // State untouched
      expect(state.accounts.get('A-113')?.balance).toBe(80_000);
      expect(state.history).toHaveLength(0);
    });
  });

  describe('Night 0 official fixture compatibility', () => {
    it('validates every delivery event in reference/Night_Watch_Night_0.json', () => {
      const fixturePath = join(
        process.cwd(),
        'reference',
        'Night_Watch_Night_0.json',
      );
      const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as {
        deliveries: Array<{ event: unknown }>;
      };

      expect(fixture.deliveries.length).toBeGreaterThan(0);

      let snapshot: ReturnType<typeof toSessionSnapshot> | null = null;
      for (const delivery of fixture.deliveries) {
        const event: Event = validation.validateStructure(delivery.event);
        validation.validateContext(event, snapshot);
        if (event.type === 'SESSION_START') {
          snapshot = toSessionSnapshot(
            createSessionState(event.session_id, event.config),
          );
        }
      }
    });
  });
});
