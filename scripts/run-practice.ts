/**
 * Official Night 0 practice runner (P-03).
 *
 * Respects delivery waves (including out-of-order `ooo` blocks). Compares
 * HTTP status and scored response fields only — never fails on `explanation`.
 *
 * Usage:
 *   npm run practice -- [baseUrl]
 *   npm run practice -- https://host.example --remap-session
 *   npm run practice -- https://host.example --session-id=P-custom
 *
 * Remote base URLs remap session_id by default so fixture S-014 cannot collide
 * with an in-memory production session. The on-disk Night 0 JSON is never modified.
 *
 * Default base URL: http://127.0.0.1:3000
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

import {
  compareDelivery,
  type FieldMismatch,
} from './practice-compare';
import {
  generatePracticeSessionId,
  parsePracticeArgs,
  remapPracticeSessionIds,
} from './practice-session';

interface Delivery {
  event: Record<string, unknown>;
  wave: string;
  block?: number;
  status: number;
  body: Record<string, unknown>;
}

interface PracticeNight {
  night: string;
  waves: Array<{ kind: string; order?: number[] }>;
  deliveries: Delivery[];
}

interface DeliveryReport {
  seq: number;
  type: string;
  pass: boolean;
  latencyMs: number;
  timedOut: boolean;
  expectedStatus: number;
  actualStatus: number;
  mismatches: FieldMismatch[];
  expectedBody: Record<string, unknown>;
  actualBody: Record<string, unknown>;
}

interface PracticeReport {
  night: string;
  baseUrl: string;
  sessionId: string;
  remappedSession: boolean;
  totalDeliveries: number;
  passed: number;
  failed: number;
  timeoutCount: number;
  errorCodeAccuracy: number | null;
  overallAccuracy: number;
  latenciesMs: number[];
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  deliveries: DeliveryReport[];
  generatedAt: string;
}

const REQUEST_TIMEOUT_MS = 8_000;

async function main(): Promise<void> {
  const { baseUrl, remapSession, sessionId: forcedSession } = parsePracticeArgs(
    process.argv,
  );
  const fixturePath = resolve(
    __dirname,
    '../reference/Night_Watch_Night_0.json',
  );
  const night = JSON.parse(
    readFileSync(fixturePath, 'utf8'),
  ) as PracticeNight;

  const originalSession = String(night.deliveries[0]?.event.session_id ?? '');
  const sessionId = remapSession
    ? forcedSession && forcedSession.length > 0
      ? forcedSession
      : generatePracticeSessionId()
    : originalSession;

  const deliveriesSource = remapSession
    ? remapPracticeSessionIds(night.deliveries, sessionId)
    : night.deliveries;

  if (remapSession) {
    console.log(
      `session remap: ${originalSession} → ${sessionId} (fixture file unchanged)`,
    );
  }

  const health = await fetchWithTimeout(`${baseUrl}/health`, 90_000);
  if (!health.ok) {
    throw new Error(`Health check failed: HTTP ${health.status}`);
  }

  const bySeq = new Map(
    deliveriesSource.map((delivery) => [
      Number(delivery.event.seq),
      delivery,
    ]),
  );

  const waves = buildSendWaves(night);
  const deliveries: DeliveryReport[] = [];
  let errorExpected = 0;
  let errorCorrect = 0;

  for (const wave of waves) {
    const settled = await Promise.all(
      wave.map(async (seq, index) => {
        if (index > 0) {
          await sleep(50);
        }
        const delivery = bySeq.get(seq);
        if (!delivery) {
          throw new Error(`Missing delivery for seq ${seq}`);
        }

        const started = performance.now();
        let timedOut = false;
        let status = 0;
        let body: Record<string, unknown> = {};

        try {
          const response = await fetchWithTimeout(
            `${baseUrl}/decide`,
            REQUEST_TIMEOUT_MS,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(delivery.event),
            },
          );
          status = response.status;
          body = (await response.json()) as Record<string, unknown>;
        } catch (error) {
          timedOut = true;
          status = 0;
          body = {
            error: 'TIMEOUT',
            message: error instanceof Error ? error.message : String(error),
          };
        }

        const latencyMs = Number((performance.now() - started).toFixed(2));
        const comparison = compareDelivery(
          delivery.status,
          delivery.body,
          status,
          body,
        );

        return {
          seq,
          type: String(delivery.event.type),
          pass: comparison.ok && !timedOut,
          latencyMs,
          timedOut,
          expectedStatus: delivery.status,
          actualStatus: status,
          mismatches: comparison.mismatches,
          expectedBody: delivery.body,
          actualBody: body,
        } satisfies DeliveryReport;
      }),
    );

    for (const item of settled) {
      deliveries.push(item);

      if (item.expectedStatus >= 400) {
        errorExpected += 1;
        if (
          item.actualStatus === item.expectedStatus &&
          stableError(item.expectedBody) === stableError(item.actualBody)
        ) {
          errorCorrect += 1;
        }
      }

      if (!item.pass) {
        console.error(`FAIL seq=${item.seq} type=${item.type} (${item.latencyMs}ms)`);
        for (const mismatch of item.mismatches) {
          console.error(
            `  field=${mismatch.field} expected=${JSON.stringify(mismatch.expected)} actual=${JSON.stringify(mismatch.actual)}`,
          );
        }
      } else {
        console.log(`PASS seq=${item.seq} type=${item.type} (${item.latencyMs}ms)`);
      }
    }
  }

  const latenciesMs = deliveries.map((item) => item.latencyMs);
  const passed = deliveries.filter((item) => item.pass).length;
  const failed = deliveries.length - passed;
  const timeoutCount = deliveries.filter((item) => item.timedOut).length;
  const sorted = [...latenciesMs].sort((a, b) => a - b);

  const report: PracticeReport = {
    night: night.night,
    baseUrl,
    sessionId,
    remappedSession: remapSession,
    totalDeliveries: deliveries.length,
    passed,
    failed,
    timeoutCount,
    errorCodeAccuracy:
      errorExpected === 0 ? null : Number((errorCorrect / errorExpected).toFixed(4)),
    overallAccuracy: Number((passed / deliveries.length).toFixed(4)),
    latenciesMs,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted[sorted.length - 1] ?? 0,
    deliveries,
    generatedAt: new Date().toISOString(),
  };

  const reportPath = resolve(__dirname, '../docs/practice-night0-report.json');
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log('\n=== Night 0 practice report ===');
  console.log(`night: ${report.night}`);
  console.log(`session: ${report.sessionId}${remapSession ? ' (remapped)' : ''}`);
  console.log(`total: ${report.totalDeliveries}`);
  console.log(`passed: ${report.passed}`);
  console.log(`failed: ${report.failed}`);
  console.log(`timeouts: ${report.timeoutCount}`);
  console.log(`accuracy: ${(report.overallAccuracy * 100).toFixed(1)}%`);
  console.log(
    `latency ms p50/p95/max: ${report.p50Ms} / ${report.p95Ms} / ${report.maxMs}`,
  );
  console.log(`report: ${reportPath}`);

  if (failed > 0 || timeoutCount > 0) {
    process.exitCode = 1;
  }
}

function buildSendWaves(night: PracticeNight): number[][] {
  const ooo = night.waves.find((wave) => wave.kind === 'ooo');
  const oooOrder = ooo?.order ?? [];
  const oooSet = new Set(oooOrder);
  const sorted = [...night.deliveries]
    .map((delivery) => Number(delivery.event.seq))
    .sort((left, right) => left - right);

  const waves: number[][] = [];
  let oooInserted = false;

  for (const seq of sorted) {
    if (oooSet.has(seq)) {
      if (!oooInserted && oooOrder.length > 0) {
        waves.push([...oooOrder]);
        oooInserted = true;
      }
      continue;
    }
    waves.push([seq]);
  }

  return waves;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) {
    return 0;
  }
  const index = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil(p * sortedAsc.length) - 1),
  );
  return sortedAsc[index];
}

function stableError(body: Record<string, unknown>): string | undefined {
  return typeof body.error === 'string' ? body.error : undefined;
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
