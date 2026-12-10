import { INestApplication } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../src/app.module';
import {
  ApiError,
  configureApiErrorHandling,
} from '../src/common/filters/api-exception.filter';
import { ACK_RESPONSE, type HttpResult } from '../src/common/types/response.types';
import { DecideService } from '../src/modules/decide/decide.service';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { SequencerService } from '../src/modules/sequencer/sequencer.service';
import { SessionsService } from '../src/modules/sessions/sessions.service';
import { ValidationService } from '../src/modules/validation/validation.service';

function makeStart(sessionId: string, gapMs = 50, rulesVersion = 'R-1') {
  return {
    session_id: sessionId,
    seq: 1,
    type: 'SESSION_START',
    ts: '2026-12-10T22:30:00+06:00',
    received_at: '2026-12-10T22:30:00+06:00',
    config: {
      night_start: '2026-12-10T22:30:00+06:00',
      night_end: '2026-12-11T04:00:00+06:00',
      hold_capacity_per_hour: 5,
      gap_timeout_ms: gapMs,
      accounts: [{ account_id: 'A-1', customer_id: 'C-1', balance: 50_000 }],
      rules: {
        version: rulesVersion,
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [],
      },
    },
  };
}

function makeLogin(sessionId: string, seq: number, device = 'D-1') {
  return {
    session_id: sessionId,
    seq,
    type: 'LOGIN',
    ts: `2026-12-10T22:3${seq}:00+06:00`,
    received_at: `2026-12-10T22:3${seq}:01+06:00`,
    customer: {
      id: 'C-1',
      segment: 'SALARIED',
      age_band: '26-35',
      account_age_days: 100,
      last_active_days: 1,
      avg_monthly_out: 10_000,
      home_geo: 'Dhaka',
    },
    device_id: device,
    geo: 'Dhaka',
    success: true,
  };
}

function makeTransfer(
  sessionId: string,
  seq: number,
  accountId = 'A-1',
  rail: 'NPSB' | 'INTERNAL' = 'NPSB',
  toAccount = 'X-1',
) {
  return {
    session_id: sessionId,
    seq,
    type: 'TRANSFER',
    ts: '2026-12-10T22:40:00+06:00',
    received_at: '2026-12-10T22:40:00+06:00',
    customer: {
      id: 'C-1',
      segment: 'SALARIED',
      age_band: '26-35',
      account_age_days: 100,
      last_active_days: 1,
      avg_monthly_out: 10_000,
      home_geo: 'Dhaka',
    },
    account_id: accountId,
    amount: 5000,
    rail,
    device_id: 'D-1',
    geo: 'Dhaka',
    counterparty: {
      account_id: toAccount,
      bank: 'Bank',
      name: 'Payee',
      first_seen: null,
    },
  };
}

/**
 * HTTP-level validation and error-contract E2E tests (Phase 09).
 *
 * Uses the real Fastify adapter, `configureApiErrorHandling`, `ValidationService`,
 * `SessionsService`, `SequencerService` and `LedgerService`. A thin test
 * `DecideService` override bridges them until Phase 10 wires the full pipeline.
 */
describe('Validation & API Error Contract (e2e)', () => {
  let app: INestApplication<App>;
  let sessions: SessionsService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DecideService)
      .useFactory({
        inject: [ModuleRef],
        factory: (moduleRef: ModuleRef) => ({
          async decide(raw: unknown): Promise<HttpResult> {
            const validation = moduleRef.get(ValidationService, {
              strict: false,
            });
            const sessionsSvc = moduleRef.get(SessionsService, {
              strict: false,
            });
            const sequencer = moduleRef.get(SequencerService, {
              strict: false,
            });
            const ledger = moduleRef.get(LedgerService, { strict: false });
            const event = validation.validateStructure(raw);
            validation.validateContext(
              event,
              sessionsSvc.snapshot(event.session_id) ?? null,
            );
            const result = await sequencer.submit(event, async (admitted) => {
              if (admitted.type === 'SESSION_START') {
                sessionsSvc.create(admitted.session_id, admitted.config);
                if (admitted.config.rules.version === 'FAIL_COMPILE') {
                  return {
                    status: 422,
                    body: { error: 'COMPILATION_FAILED' },
                  };
                }
                sessionsSvc.appendHistory(admitted.session_id, admitted);
                return { status: 200, body: { ...ACK_RESPONSE } };
              }
              const state = sessionsSvc.get(admitted.session_id)!;
              if (admitted.type === 'TRANSFER') {
                const body = ledger.apply(
                  admitted,
                  {
                    decision: 'APPROVE',
                    reason_codes: ['NONE'],
                    matched_rules: [],
                    freeze: false,
                  },
                  state,
                );
                sessionsSvc.appendHistory(admitted.session_id, admitted);
                return { status: 200, body };
              }
              sessionsSvc.appendHistory(admitted.session_id, admitted);
              return { status: 200, body: { ...ACK_RESPONSE } };
            });

            if (result.status !== 200 && 'error' in result.body) {
              throw new ApiError(result.body.error, result.status);
            }
            return result;
          },
        }),
      })
      .compile();

    const fastifyApp =
      moduleFixture.createNestApplication<NestFastifyApplication>(
        new FastifyAdapter(),
      );
    configureApiErrorHandling(fastifyApp);

    await fastifyApp.init();
    await fastifyApp.getHttpAdapter().getInstance().ready();

    sessions = moduleFixture.get(SessionsService);
    app = fastifyApp as unknown as INestApplication<App>;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('maps Fastify malformed JSON and non-object JSON to 400 MALFORMED_JSON', async () => {
    const badSyntax = await request(app.getHttpServer())
      .post('/decide')
      .set('content-type', 'application/json')
      .send('{not valid json');
    expect(badSyntax.status).toBe(400);
    expect(badSyntax.body).toEqual({ error: 'MALFORMED_JSON' });

    const emptyBody = await request(app.getHttpServer())
      .post('/decide')
      .set('content-type', 'application/json')
      .send('');
    expect(emptyBody.status).toBe(400);
    expect(emptyBody.body).toEqual({ error: 'MALFORMED_JSON' });

    const arrayBody = await request(app.getHttpServer())
      .post('/decide')
      .set('content-type', 'application/json')
      .send('[1, 2, 3]');
    expect(arrayBody.status).toBe(400);
    expect(arrayBody.body).toEqual({ error: 'MALFORMED_JSON' });
  });

  it('maps MISSING_FIELD, INVALID_FIELD, UNKNOWN_TYPE, UNKNOWN_SESSION, UNKNOWN_ACCOUNT', async () => {
    const missing = await request(app.getHttpServer())
      .post('/decide')
      .send({ session_id: 'S-E2E', seq: 1 });
    expect(missing.status).toBe(400);
    expect(missing.body).toEqual({ error: 'MISSING_FIELD' });

    const unknownType = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: 'S-E2E',
        seq: 1,
        type: 'CRYPTO_SWAP',
        ts: '2026-12-10T22:30:00+06:00',
        received_at: '2026-12-10T22:30:00+06:00',
      });
    expect(unknownType.status).toBe(400);
    expect(unknownType.body).toEqual({ error: 'UNKNOWN_TYPE' });

    const invalid = await request(app.getHttpServer())
      .post('/decide')
      .send({ ...makeLogin('S-E2E', 2), success: 'yes' });
    expect(invalid.status).toBe(400);
    expect(invalid.body).toEqual({ error: 'INVALID_FIELD' });

    const unknownSession = await request(app.getHttpServer())
      .post('/decide')
      .send(makeLogin('S-NO-START', 2));
    expect(unknownSession.status).toBe(400);
    expect(unknownSession.body).toEqual({ error: 'UNKNOWN_SESSION' });

    // Start valid session
    const started = await request(app.getHttpServer())
      .post('/decide')
      .send(makeStart('S-E2E'));
    expect(started.status).toBe(200);

    // Unknown source account — must NOT consume seq 2 or mutate balance
    const unknownAcc = await request(app.getHttpServer())
      .post('/decide')
      .send(makeTransfer('S-E2E', 2, 'A-GHOST'));
    expect(unknownAcc.status).toBe(400);
    expect(unknownAcc.body).toEqual({ error: 'UNKNOWN_ACCOUNT' });
    expect(sessions.getAccount('S-E2E', 'A-1')?.balance).toBe(50_000);

    // Unknown INTERNAL receiver — must NOT consume seq 2
    const unknownRecv = await request(app.getHttpServer())
      .post('/decide')
      .send(makeTransfer('S-E2E', 2, 'A-1', 'INTERNAL', 'A-GHOST'));
    expect(unknownRecv.status).toBe(400);
    expect(unknownRecv.body).toEqual({ error: 'UNKNOWN_ACCOUNT' });

    // Valid event at seq 2 succeeds because prior 400s did not consume seq 2
    const validSeq2 = await request(app.getHttpServer())
      .post('/decide')
      .send(makeLogin('S-E2E', 2));
    expect(validSeq2.status).toBe(200);
  });

  it('maps 409 PAYLOAD_MISMATCH, 409 STALE_SEQ, and 422 COMPILATION_FAILED', async () => {
    await request(app.getHttpServer())
      .post('/decide')
      .send(makeStart('S-CONFLICT', 40));

    await request(app.getHttpServer())
      .post('/decide')
      .send(makeLogin('S-CONFLICT', 2, 'D-1'));

    const mismatch = await request(app.getHttpServer())
      .post('/decide')
      .send(makeLogin('S-CONFLICT', 2, 'D-DIFFERENT'));
    expect(mismatch.status).toBe(409);
    expect(mismatch.body).toEqual({ error: 'PAYLOAD_MISMATCH' });

    // Send seq 4 while seq 3 is missing -> gap timeout skips seq 3
    const seq4 = await request(app.getHttpServer())
      .post('/decide')
      .send(makeLogin('S-CONFLICT', 4));
    expect(seq4.status).toBe(200);

    const stale = await request(app.getHttpServer())
      .post('/decide')
      .send(makeLogin('S-CONFLICT', 3));
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({ error: 'STALE_SEQ' });

    // Compilation failure returns 422, consumes seq 1, and replays 422 on duplicate
    const failStart = makeStart('S-FAIL', 40, 'FAIL_COMPILE');
    const first422 = await request(app.getHttpServer())
      .post('/decide')
      .send(failStart);
    expect(first422.status).toBe(422);
    expect(first422.body).toEqual({ error: 'COMPILATION_FAILED' });

    const replay422 = await request(app.getHttpServer())
      .post('/decide')
      .send(failStart);
    expect(replay422.status).toBe(422);
    expect(replay422.body).toEqual({ error: 'COMPILATION_FAILED' });
  });
});
