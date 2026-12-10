/**
 * Performance / concurrency benchmark against a live base URL.
 *
 * Usage: npm run bench -- [baseUrl] [burstSize]
 * Default: http://127.0.0.1:3000 , burst 30
 *
 * Respects the official 8s decide deadline. Does not claim official scores.
 */

import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DECIDE_LIMIT_MS = 8_000;

interface LatencySample {
  label: string;
  ms: number;
  status: number;
  ok: boolean;
}

async function main(): Promise<void> {
  const baseUrl = (process.argv[2] ?? 'http://127.0.0.1:3000').replace(
    /\/$/,
    '',
  );
  const burstSize = Number(process.argv[3] ?? 30);

  const healthStarted = performance.now();
  const health = await fetch(`${baseUrl}/health`);
  const coldStartMs = Number((performance.now() - healthStarted).toFixed(2));
  if (!health.ok) {
    throw new Error(`Health failed: ${health.status}`);
  }

  const samples: LatencySample[] = [];
  const sessionWarm = `BENCH-WARM-${Date.now()}`;

  // Warm path: start + simple login (compilation of empty rules).
  samples.push(
    await timedDecide(baseUrl, 'compile_empty_rules', {
      session_id: sessionWarm,
      seq: 1,
      type: 'SESSION_START',
      ts: '2026-12-01T22:00:00+06:00',
      received_at: '2026-12-01T22:00:00+06:00',
      config: {
        night_start: '2026-12-01T22:00:00+06:00',
        night_end: '2026-12-02T04:00:00+06:00',
        hold_capacity_per_hour: 10,
        gap_timeout_ms: 100,
        accounts: [
          { account_id: 'A-B1', customer_id: 'C-B1', balance: 100_000 },
        ],
        rules: {
          version: 'R-BENCH',
          default: { decision: 'APPROVE', reason: 'NONE' },
          rules: [],
        },
      },
    }),
  );

  samples.push(
    await timedDecide(baseUrl, 'txn_login', {
      session_id: sessionWarm,
      seq: 2,
      type: 'LOGIN',
      ts: '2026-12-01T22:01:00+06:00',
      received_at: '2026-12-01T22:01:00+06:00',
      customer: customer('C-B1'),
      device_id: 'D-B1',
      geo: 'Dhaka',
      success: true,
    }),
  );

  // Concurrent independent sessions (isolation + concurrency).
  const concurrentSessions = 8;
  const concurrentStarted = performance.now();
  const concurrent = await Promise.all(
    Array.from({ length: concurrentSessions }, async (_, index) => {
      const sessionId = `BENCH-CON-${Date.now()}-${index}`;
      return timedDecide(baseUrl, `concurrent_start_${index}`, {
        session_id: sessionId,
        seq: 1,
        type: 'SESSION_START',
        ts: '2026-12-01T22:00:00+06:00',
        received_at: '2026-12-01T22:00:00+06:00',
        config: {
          night_start: '2026-12-01T22:00:00+06:00',
          night_end: '2026-12-02T04:00:00+06:00',
          hold_capacity_per_hour: 3,
          gap_timeout_ms: 80,
          accounts: [
            {
              account_id: `A-C${index}`,
              customer_id: `C-C${index}`,
              balance: 50_000 + index * 100,
            },
          ],
          rules: {
            version: `R-C${index}`,
            default: { decision: 'APPROVE', reason: 'NONE' },
            rules: [],
          },
        },
      });
    }),
  );
  const concurrentWallMs = Number(
    (performance.now() - concurrentStarted).toFixed(2),
  );
  samples.push(...concurrent);

  // Burst of ~30 sequential money-out approvals in one warm session.
  const burstSession = `BENCH-BURST-${Date.now()}`;
  await timedDecide(baseUrl, 'burst_start', {
    session_id: burstSession,
    seq: 1,
    type: 'SESSION_START',
    ts: '2026-12-01T22:00:00+06:00',
    received_at: '2026-12-01T22:00:00+06:00',
    config: {
      night_start: '2026-12-01T22:00:00+06:00',
      night_end: '2026-12-02T04:00:00+06:00',
      hold_capacity_per_hour: 50,
      gap_timeout_ms: 50,
      accounts: [
        { account_id: 'A-BURST', customer_id: 'C-BURST', balance: 1_000_000 },
      ],
      rules: {
        version: 'R-BURST',
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [],
      },
    },
  });

  const burstStarted = performance.now();
  for (let index = 0; index < burstSize; index += 1) {
    const seq = index + 2;
    const minute = String((index % 50) + 1).padStart(2, '0');
    samples.push(
      await timedDecide(baseUrl, `burst_txn_${seq}`, {
        session_id: burstSession,
        seq,
        type: 'TRANSFER',
        ts: `2026-12-01T22:${minute}:00+06:00`,
        received_at: `2026-12-01T22:${minute}:00+06:00`,
        customer: customer('C-BURST'),
        account_id: 'A-BURST',
        amount: 100 + index,
        rail: 'NPSB',
        device_id: 'D-BURST',
        geo: 'Dhaka',
        counterparty: {
          account_id: `X-${index}`,
          bank: 'Bank',
          name: 'Payee',
          first_seen: null,
        },
      }),
    );
  }
  const burstWallMs = Number((performance.now() - burstStarted).toFixed(2));

  // Gap wait: send future seq, measure wait bounded by gap_timeout_ms.
  const gapSession = `BENCH-GAP-${Date.now()}`;
  await timedDecide(baseUrl, 'gap_start', {
    session_id: gapSession,
    seq: 1,
    type: 'SESSION_START',
    ts: '2026-12-01T22:00:00+06:00',
    received_at: '2026-12-01T22:00:00+06:00',
    config: {
      night_start: '2026-12-01T22:00:00+06:00',
      night_end: '2026-12-02T04:00:00+06:00',
      hold_capacity_per_hour: 5,
      gap_timeout_ms: 150,
      accounts: [
        { account_id: 'A-GAP', customer_id: 'C-GAP', balance: 10_000 },
      ],
      rules: {
        version: 'R-GAP',
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [],
      },
    },
  });

  const gapSample = await timedDecide(baseUrl, 'gap_wait_future_seq', {
    session_id: gapSession,
    seq: 3,
    type: 'LOGIN',
    ts: '2026-12-01T22:02:00+06:00',
    received_at: '2026-12-01T22:02:00+06:00',
    customer: customer('C-GAP'),
    device_id: 'D-GAP',
    geo: 'Dhaka',
    success: true,
  });
  samples.push(gapSample);

  const mem = process.memoryUsage();
  const decideSamples = samples.filter((sample) => sample.label !== 'health');
  const overBudget = decideSamples.filter(
    (sample) => sample.ms > DECIDE_LIMIT_MS,
  ).length;
  const errors = decideSamples.filter((sample) => !sample.ok).length;
  const sorted = [...decideSamples.map((sample) => sample.ms)].sort(
    (a, b) => a - b,
  );

  const report = {
    baseUrl,
    generatedAt: new Date().toISOString(),
    coldStartHealthMs: coldStartMs,
    concurrentSessions,
    concurrentWallMs,
    burstSize,
    burstWallMs,
    gapWaitMs: gapSample.ms,
    decideCount: decideSamples.length,
    errorCount: errors,
    over8sCount: overBudget,
    latencyMs: {
      p50: percentile(sorted, 0.5),
      p95: percentile(sorted, 0.95),
      max: sorted[sorted.length - 1] ?? 0,
    },
    memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(2)),
    memoryHeapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
    samples: decideSamples,
    note: 'Local bench only — not an official Night Watch score.',
  };

  const outPath = resolve(__dirname, '../docs/benchmark-report.json');
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log('=== Benchmark report ===');
  console.log(`cold-start health: ${coldStartMs}ms`);
  console.log(
    `concurrent ${concurrentSessions} sessions wall: ${concurrentWallMs}ms`,
  );
  console.log(`burst ${burstSize} wall: ${burstWallMs}ms`);
  console.log(`gap wait sample: ${gapSample.ms}ms`);
  console.log(
    `latency p50/p95/max: ${report.latencyMs.p50} / ${report.latencyMs.p95} / ${report.latencyMs.max}`,
  );
  console.log(`errors: ${errors}, over 8s: ${overBudget}`);
  console.log(
    `client RSS/heap MB: ${report.memoryRssMb} / ${report.memoryHeapUsedMb}`,
  );
  console.log(`report: ${outPath}`);

  if (errors > 0 || overBudget > 0) {
    process.exitCode = 1;
  }
}

function customer(id: string) {
  return {
    id,
    segment: 'GENERAL',
    age_band: '26-35',
    account_age_days: 100,
    last_active_days: 1,
    avg_monthly_out: 10_000,
    home_geo: 'Dhaka',
  };
}

async function timedDecide(
  baseUrl: string,
  label: string,
  body: Record<string, unknown>,
): Promise<LatencySample> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DECIDE_LIMIT_MS + 500);
  const started = performance.now();
  try {
    const response = await fetch(`${baseUrl}/decide`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const ms = Number((performance.now() - started).toFixed(2));
    const payload = (await response.json()) as Record<string, unknown>;
    const ok =
      response.status < 500 &&
      !(typeof payload.error === 'string' && payload.error === 'TIMEOUT');
    return { label, ms, status: response.status, ok: ok && response.status < 500 };
  } catch {
    return {
      label,
      ms: Number((performance.now() - started).toFixed(2)),
      status: 0,
      ok: false,
    };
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

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
