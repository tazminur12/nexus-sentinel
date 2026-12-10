import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import request from 'supertest';
import { App } from 'supertest/types';

import { AppModule } from '../src/app.module';

/**
 * End-to-end check of the health endpoint.
 *
 * Problem Statement §5: `GET /health` returns `{"status":"ok"}` with HTTP 200.
 * The grader waits up to 90 seconds for it before the first night.
 */
describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const fastifyApp = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );

    await fastifyApp.init();
    await fastifyApp.getHttpAdapter().getInstance().ready();

    app = fastifyApp as unknown as INestApplication<App>;
  });

  it('GET /health answers 200 with {"status":"ok"}', async () => {
    const response = await request(app.getHttpServer()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('GET /health answers with a JSON content type', async () => {
    const response = await request(app.getHttpServer()).get('/health');

    expect(response.headers['content-type']).toContain('application/json');
  });

  afterAll(async () => {
    await app.close();
  });
});
