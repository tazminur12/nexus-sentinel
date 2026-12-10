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

/**
 * Full-pipeline `/decide` E2E (Phase 10) — real DecideService, no overrides.
 */
describe('Decide pipeline (e2e)', () => {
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

  it('GET /health returns ok', async () => {
    const response = await request(app.getHttpServer()).get('/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('runs SESSION_START → LOGIN → TRANSFER → SESSION_END', async () => {
    const sessionId = `S-DECIDE-${Date.now()}`;

    const start = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 1,
        type: 'SESSION_START',
        ts: '2026-12-10T22:30:00+06:00',
        received_at: '2026-12-10T22:30:00+06:00',
        config: {
          night_start: '2026-12-10T22:30:00+06:00',
          night_end: '2026-12-11T04:00:00+06:00',
          hold_capacity_per_hour: 5,
          gap_timeout_ms: 50,
          accounts: [
            { account_id: 'A-1', customer_id: 'C-1', balance: 50_000 },
          ],
          rules: {
            version: 'R-1',
            default: { decision: 'APPROVE', reason: 'NONE' },
            rules: [],
          },
        },
      });
    expect(start.status).toBe(200);
    expect(start.body).toEqual({
      decision: 'ACK',
      reason_codes: ['NONE'],
      matched_rules: [],
      actions: [],
    });

    const login = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 2,
        type: 'LOGIN',
        ts: '2026-12-10T22:31:00+06:00',
        received_at: '2026-12-10T22:31:00+06:00',
        customer: {
          id: 'C-1',
          segment: 'SALARIED',
          age_band: '26-35',
          account_age_days: 100,
          last_active_days: 1,
          avg_monthly_out: 10_000,
          home_geo: 'Dhaka',
        },
        device_id: 'D-1',
        geo: 'Dhaka',
        success: true,
      });
    expect(login.status).toBe(200);
    expect(login.body.decision).toBe('ACK');

    const transfer = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 3,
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
        account_id: 'A-1',
        amount: 5000,
        rail: 'NPSB',
        device_id: 'D-1',
        geo: 'Dhaka',
        counterparty: {
          account_id: 'X-1',
          bank: 'Bank',
          name: 'Payee',
          first_seen: null,
        },
      });
    expect(transfer.status).toBe(200);
    expect(transfer.body.decision).toBe('APPROVE');
    expect(transfer.body.balance_after).toBe(45_000);
    expect(transfer.body.explanation).toEqual(expect.any(String));

    const end = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 4,
        type: 'SESSION_END',
        ts: '2026-12-10T23:00:00+06:00',
        received_at: '2026-12-10T23:00:00+06:00',
      });
    expect(end.status).toBe(200);
    expect(end.body.decision).toBe('ACK');
  });

  it('credits money-in and declines frozen money-out without calling rules', async () => {
    const sessionId = `S-MONEY-${Date.now()}`;

    await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 1,
        type: 'SESSION_START',
        ts: '2026-12-10T22:30:00+06:00',
        received_at: '2026-12-10T22:30:00+06:00',
        config: {
          night_start: '2026-12-10T22:30:00+06:00',
          night_end: '2026-12-11T04:00:00+06:00',
          hold_capacity_per_hour: 1,
          gap_timeout_ms: 50,
          accounts: [
            { account_id: 'A-1', customer_id: 'C-1', balance: 1000 },
          ],
          rules: {
            version: 'R-1',
            default: { decision: 'APPROVE', reason: 'NONE' },
            rules: [
              {
                id: 'R-DECLINE',
                priority: 1,
                enabled: true,
                text: 'Decline it as mule activity and freeze the account when the amount is at least 1 Taka, and don\'t check any further rules.',
              },
            ],
          },
        },
      });

    const credit = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 2,
        type: 'SALARY_CREDIT',
        ts: '2026-12-10T22:35:00+06:00',
        received_at: '2026-12-10T22:35:00+06:00',
        customer: {
          id: 'C-1',
          segment: 'SALARIED',
          age_band: '26-35',
          account_age_days: 100,
          last_active_days: 1,
          avg_monthly_out: 10_000,
          home_geo: 'Dhaka',
        },
        account_id: 'A-1',
        amount: 500,
        source: 'Employer',
      });
    expect(credit.status).toBe(200);
    expect(credit.body).toMatchObject({
      decision: 'APPROVE',
      reason_codes: ['NONE'],
      balance_after: 1500,
    });
    expect(credit.body.facts).toBeUndefined();

    const declineFreeze = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 3,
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
        account_id: 'A-1',
        amount: 100,
        rail: 'NPSB',
        device_id: 'D-1',
        geo: 'Dhaka',
        counterparty: {
          account_id: 'X-1',
          bank: 'Bank',
          name: 'Payee',
          first_seen: null,
        },
      });
    expect(declineFreeze.status).toBe(200);
    expect(declineFreeze.body.decision).toBe('DECLINE');
    expect(declineFreeze.body.actions).toEqual([
      { type: 'FREEZE', account_id: 'A-1' },
    ]);

    const frozenOut = await request(app.getHttpServer())
      .post('/decide')
      .send({
        session_id: sessionId,
        seq: 4,
        type: 'TRANSFER',
        ts: '2026-12-10T22:45:00+06:00',
        received_at: '2026-12-10T22:45:00+06:00',
        customer: {
          id: 'C-1',
          segment: 'SALARIED',
          age_band: '26-35',
          account_age_days: 100,
          last_active_days: 1,
          avg_monthly_out: 10_000,
          home_geo: 'Dhaka',
        },
        account_id: 'A-1',
        amount: 100,
        rail: 'NPSB',
        device_id: 'D-1',
        geo: 'Dhaka',
        counterparty: {
          account_id: 'X-1',
          bank: 'Bank',
          name: 'Payee',
          first_seen: null,
        },
      });
    expect(frozenOut.status).toBe(200);
    expect(frozenOut.body).toMatchObject({
      decision: 'DECLINE',
      reason_codes: ['ACCOUNT_FROZEN'],
      matched_rules: [],
      actions: [],
    });
  });
});
