import { INestApplication } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../src/app.module';
import { configureApiErrorHandling } from '../src/common/filters/api-exception.filter';
import {
  CUSTOMER_A,
  CUSTOMER_B,
  RULE_HIGH_AMOUNT_DECLINE,
  RULE_HOLD_AMOUNT,
  analystVerdict,
  envelope,
  loginEvent,
  rulesUpdate,
  sessionStart,
  transferEvent,
} from './helpers/synthetic-fixtures';

/**
 * Synthetic hidden-night scenarios (Phase 11).
 * Independent of Night 0 expected bodies — probes scoring dimensions.
 */
describe('Synthetic hidden nights (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const fastifyApp =
      moduleFixture.createNestApplication<NestFastifyApplication>(
        new FastifyAdapter(),
      );
    configureApiErrorHandling(fastifyApp);
    await fastifyApp.init();
    await fastifyApp.getHttpAdapter().getInstance().ready();
    app = fastifyApp as unknown as INestApplication<App>;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  function decide(body: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/decide').send(body);
  }

  it('applies nested priority rules, hold capacity override, and freeze', async () => {
    const sessionId = `SYN-RULES-${Date.now()}`;

    const start = await decide(
      sessionStart(sessionId, {
        holdCapacity: 1,
        rulesVersion: 'R-SYN-NESTED',
        rules: [RULE_HOLD_AMOUNT, RULE_HIGH_AMOUNT_DECLINE],
        accounts: [
          { account_id: 'A-SYN-1', customer_id: CUSTOMER_A.id, balance: 100_000 },
        ],
      }),
    );
    expect(start.status).toBe(200);

    const hold = await decide(
      transferEvent(sessionId, 2, '2026-11-01T21:10:00+06:00', {
        amount: 12_000,
        rail: 'NPSB',
        counterparty: 'X-EXT-1',
      }),
    );
    expect(hold.status).toBe(200);
    expect(hold.body.decision).toBe('HOLD');
    expect(hold.body.matched_rules).toContain('R-SYN-HOLD');
    expect(hold.body.balance_after).toBe(88_000);

    // Capacity exhausted in same Dhaka hour → APPROVE with HOLD_CAPACITY_EXCEEDED.
    const capacity = await decide(
      transferEvent(sessionId, 3, '2026-11-01T21:20:00+06:00', {
        amount: 11_000,
        rail: 'NPSB',
        counterparty: 'X-EXT-2',
      }),
    );
    expect(capacity.status).toBe(200);
    expect(capacity.body.decision).toBe('APPROVE');
    expect(capacity.body.reason_codes).toEqual(['HOLD_CAPACITY_EXCEEDED']);
    expect(capacity.body.matched_rules).toContain('R-SYN-HOLD');
    expect(capacity.body.balance_after).toBe(77_000);

    const decline = await decide(
      transferEvent(sessionId, 4, '2026-11-01T21:30:00+06:00', {
        amount: 25_000,
        rail: 'NPSB',
        counterparty: 'X-EXT-3',
      }),
    );
    expect(decline.status).toBe(200);
    expect(decline.body.decision).toBe('DECLINE');
    expect(decline.body.matched_rules).toContain('R-SYN-HIGH');
    expect(decline.body.actions).toEqual([
      { type: 'FREEZE', account_id: 'A-SYN-1' },
    ]);
    expect(decline.body.balance_after).toBe(77_000);
  });

  it('credits INTERNAL receiver and isolates concurrent sessions', async () => {
    const sessionA = `SYN-ISO-A-${Date.now()}`;
    const sessionB = `SYN-ISO-B-${Date.now()}`;

    await Promise.all([
      decide(
        sessionStart(sessionA, {
          accounts: [
            {
              account_id: 'A-SYN-1',
              customer_id: CUSTOMER_A.id,
              balance: 50_000,
            },
            {
              account_id: 'A-SYN-2',
              customer_id: CUSTOMER_B.id,
              balance: 10_000,
            },
          ],
        }),
      ),
      decide(
        sessionStart(sessionB, {
          accounts: [
            {
              account_id: 'A-SYN-1',
              customer_id: CUSTOMER_A.id,
              balance: 9_000,
            },
          ],
          rules: [RULE_HIGH_AMOUNT_DECLINE],
        }),
      ),
    ]);

    const [internal, other] = await Promise.all([
      decide(
        transferEvent(sessionA, 2, '2026-11-01T21:05:00+06:00', {
          amount: 7_000,
          rail: 'INTERNAL',
          counterparty: 'A-SYN-2',
          customer: CUSTOMER_A,
          accountId: 'A-SYN-1',
        }),
      ),
      decide(
        transferEvent(sessionB, 2, '2026-11-01T21:05:00+06:00', {
          amount: 25_000,
          rail: 'NPSB',
          counterparty: 'X-1',
          customer: CUSTOMER_A,
          accountId: 'A-SYN-1',
        }),
      ),
    ]);

    expect(internal.status).toBe(200);
    expect(internal.body.decision).toBe('APPROVE');
    expect(internal.body.balance_after).toBe(43_000);

    expect(other.status).toBe(200);
    // Session B starts with 9k — insufficient before rules.
    expect(other.body.decision).toBe('DECLINE');
    expect(other.body.reason_codes).toEqual(['INSUFFICIENT_FUNDS']);
  });

  it('handles duplicate delivery, payload mismatch, and stale seq after gap', async () => {
    const sessionId = `SYN-SEQ-${Date.now()}`;

    await decide(
      sessionStart(sessionId, {
        gapTimeoutMs: 60,
        accounts: [
          { account_id: 'A-SYN-1', customer_id: CUSTOMER_A.id, balance: 20_000 },
        ],
      }),
    );

    const login = loginEvent(sessionId, 2, '2026-11-01T21:01:00+06:00', {
      success: true,
    });
    const first = await decide(login);
    expect(first.status).toBe(200);

    const dup = await decide(login);
    expect(dup.status).toBe(200);
    expect(dup.body).toEqual(first.body);

    const mismatch = await decide({
      ...login,
      device_id: 'D-OTHER',
    });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body).toEqual({ error: 'PAYLOAD_MISMATCH' });

    // Skip seq 3; buffer 4 (must start the SuperTest request immediately),
    // wait past gap_timeout_ms, then deliver 3 → STALE_SEQ.
    const futurePromise = Promise.resolve(
      decide(
        transferEvent(sessionId, 4, '2026-11-01T21:04:00+06:00', {
          amount: 100,
          rail: 'NPSB',
          counterparty: 'X-9',
        }),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    await new Promise((resolve) => setTimeout(resolve, 150));
    const lateMissing = await decide(
      loginEvent(sessionId, 3, '2026-11-01T21:02:00+06:00', { success: false }),
    );
    const futureRes = await futurePromise;

    expect(lateMissing.status).toBe(409);
    expect(lateMissing.body).toEqual({ error: 'STALE_SEQ' });
    expect(futureRes.status).toBe(200);
  });

  it('applies ruleset update without rewriting cached duplicate responses', async () => {
    const sessionId = `SYN-UPD-${Date.now()}`;

    await decide(
      sessionStart(sessionId, {
        rules: [],
        accounts: [
          { account_id: 'A-SYN-1', customer_id: CUSTOMER_A.id, balance: 60_000 },
        ],
      }),
    );

    const txn = transferEvent(sessionId, 2, '2026-11-01T21:10:00+06:00', {
      amount: 25_000,
      rail: 'NPSB',
      counterparty: 'X-1',
    });
    const approved = await decide(txn);
    expect(approved.body.decision).toBe('APPROVE');

    await decide(
      rulesUpdate(sessionId, 3, '2026-11-01T21:15:00+06:00', 'R-SYN-2', [
        RULE_HIGH_AMOUNT_DECLINE,
      ]),
    );

    const cached = await decide(txn);
    expect(cached.status).toBe(200);
    expect(cached.body).toEqual(approved.body);

    const next = await decide(
      transferEvent(sessionId, 4, '2026-11-01T21:20:00+06:00', {
        amount: 25_000,
        rail: 'NPSB',
        counterparty: 'X-2',
      }),
    );
    expect(next.body.decision).toBe('DECLINE');
  });

  it('releases FRAUD holds and ignores repeated verdict effects', async () => {
    const sessionId = `SYN-VER-${Date.now()}`;

    await decide(
      sessionStart(sessionId, {
        holdCapacity: 5,
        rules: [RULE_HOLD_AMOUNT],
        accounts: [
          { account_id: 'A-SYN-1', customer_id: CUSTOMER_A.id, balance: 50_000 },
          { account_id: 'A-SYN-2', customer_id: CUSTOMER_B.id, balance: 1_000 },
        ],
      }),
    );

    const held = await decide(
      transferEvent(sessionId, 2, '2026-11-01T21:10:00+06:00', {
        amount: 15_000,
        rail: 'INTERNAL',
        counterparty: 'A-SYN-2',
      }),
    );
    expect(held.body.decision).toBe('HOLD');
    expect(held.body.balance_after).toBe(35_000);

    const fraud = await decide(
      analystVerdict(sessionId, 3, '2026-11-01T21:20:00+06:00', 2, 'FRAUD'),
    );
    expect(fraud.status).toBe(200);
    expect(fraud.body.decision).toBe('ACK');

    // Balance restored after FRAUD release; receiver not credited.
    const probe = await decide(
      transferEvent(sessionId, 4, '2026-11-01T21:25:00+06:00', {
        amount: 1_000,
        rail: 'NPSB',
        counterparty: 'X-OUT',
      }),
    );
    // After release available is 50k again; 1k amount with hold rule (>=10k) → APPROVE default path
    // Actually amount 1000 < 10000 so default APPROVE, balance 49000
    expect(probe.body.decision).toBe('APPROVE');
    expect(probe.body.balance_after).toBe(49_000);

    const repeat = await decide(
      analystVerdict(sessionId, 5, '2026-11-01T21:30:00+06:00', 2, 'FRAUD'),
    );
    expect(repeat.status).toBe(200);
    expect(repeat.body.decision).toBe('ACK');

    const afterRepeat = await decide(
      transferEvent(sessionId, 6, '2026-11-01T21:35:00+06:00', {
        amount: 500,
        rail: 'NPSB',
        counterparty: 'X-OUT-2',
      }),
    );
    expect(afterRepeat.body.balance_after).toBe(48_500);
  });

  it('rejects invalid events without consuming seq, and unknown session', async () => {
    const unknown = await decide(
      loginEvent('NO-SUCH-SESSION', 1, '2026-11-01T21:00:00+06:00', {
        success: true,
      }),
    );
    expect(unknown.status).toBe(400);
    expect(unknown.body).toEqual({ error: 'UNKNOWN_SESSION' });

    const sessionId = `SYN-VAL-${Date.now()}`;
    await decide(sessionStart(sessionId));

    const bad = await decide(
      envelope(sessionId, 2, 'TRANSFER', '2026-11-01T21:01:00+06:00', {
        customer: CUSTOMER_A,
        account_id: 'A-SYN-1',
        amount: -5,
        rail: 'NPSB',
        device_id: 'D-1',
        geo: 'Dhaka',
        counterparty: {
          account_id: 'X-1',
          bank: 'B',
          name: 'N',
          first_seen: null,
        },
      }),
    );
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/INVALID_FIELD|MISSING_FIELD/);

    const ok = await decide(
      loginEvent(sessionId, 2, '2026-11-01T21:01:00+06:00', { success: true }),
    );
    expect(ok.status).toBe(200);
  });

  it('returns COMPILATION_FAILED for uncompilable rules without OpenAI', async () => {
    // Isolate from any live OPENAI_API_KEY so failure is deterministic.
    const { CompilerService } = await import(
      '../src/modules/compiler/compiler.service'
    );
    const compiler = app.get(CompilerService);
    const spy = jest
      .spyOn(compiler, 'compile')
      .mockRejectedValue(Object.assign(new Error('forced'), { code: 'x' }));

    const sessionId = `SYN-COMP-${Date.now()}`;
    try {
      const start = await decide(
        sessionStart(sessionId, {
          rules: [
            {
              id: 'R-BAD',
              priority: 1,
              enabled: true,
              text: 'This rule wording is intentionally nonsense and cannot compile.',
            },
          ],
        }),
      );

      expect(start.status).toBe(422);
      expect(start.body).toEqual({ error: 'COMPILATION_FAILED' });

      const retry = await decide(
        sessionStart(sessionId, {
          rules: [
            {
              id: 'R-BAD',
              priority: 1,
              enabled: true,
              text: 'This rule wording is intentionally nonsense and cannot compile.',
            },
          ],
        }),
      );
      expect(retry.status).toBe(422);
      expect(retry.body).toEqual({ error: 'COMPILATION_FAILED' });
    } finally {
      spy.mockRestore();
    }
  });

  it('echoes missing facts as null for enabled rules referencing them', async () => {
    const sessionId = `SYN-FACT-${Date.now()}`;

    // Night-0 style ATO-03 hold uses failed_logins_45m + mins_since_sim_swap.
    const ato03 =
      'If the customer has failed to log in 2 or more times in the 45 minutes before this event, and their SIM was swapped 60 minutes ago or less, hold it for the analysts as an account takeover, and keep checking the rest.';

    await decide(
      sessionStart(sessionId, {
        rules: [
          {
            id: 'R-ATO-03',
            priority: 20,
            enabled: true,
            text: ato03,
          },
        ],
        accounts: [
          { account_id: 'A-SYN-1', customer_id: CUSTOMER_A.id, balance: 30_000 },
        ],
      }),
    );

    const txn = await decide(
      transferEvent(sessionId, 2, '2026-11-01T21:40:00+06:00', {
        amount: 500,
        rail: 'NPSB',
        counterparty: 'X-1',
      }),
    );
    expect(txn.status).toBe(200);
    expect(txn.body.decision).toBe('APPROVE');
    expect(txn.body.facts).toBeDefined();
    expect(txn.body.facts['f.failed_logins_45m']).toBe(0);
    expect(txn.body.facts['f.mins_since_sim_swap']).toBeNull();
  });
});
