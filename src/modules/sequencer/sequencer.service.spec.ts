import { ApiError } from '../../common/filters/api-exception.filter';
import type { SequencerProcessFn } from '../../common/contracts';
import type { Event, SessionConfig } from '../../common/types/event.types';
import {
  ACK_RESPONSE,
  type HttpResult,
} from '../../common/types/response.types';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { LedgerService } from '../ledger/ledger.service';
import { SessionsService } from '../sessions/sessions.service';
import { SequencerService } from './sequencer.service';

const customer = (id: string) => ({
  id,
  segment: 'SALARIED' as const,
  age_band: '26-35' as const,
  account_age_days: 1000,
  last_active_days: 1,
  avg_monthly_out: 30_000,
  home_geo: 'Dhaka',
});

function config(gap = 1500, balance = 5_000): SessionConfig {
  return {
    night_start: '2026-12-10T22:30:00+06:00',
    night_end: '2026-12-11T04:00:00+06:00',
    hold_capacity_per_hour: 5,
    gap_timeout_ms: gap,
    accounts: [
      { account_id: 'A-1', customer_id: 'C-1', balance },
      { account_id: 'A-2', customer_id: 'C-2', balance },
    ],
    rules: { version: 'R-1', default: { decision: 'APPROVE', reason: 'NONE' }, rules: [] },
  };
}

const startEv = (sid: string, gap = 1500, balance = 5_000): Event => ({
  session_id: sid,
  seq: 1,
  type: 'SESSION_START',
  ts: '2026-12-10T22:30:00+06:00',
  received_at: '2026-12-10T22:30:00+06:00',
  config: config(gap, balance),
});

const loginEv = (sid: string, seq: number, device = 'D-1'): Event => ({
  session_id: sid,
  seq,
  type: 'LOGIN',
  ts: '2026-12-10T22:40:00+06:00',
  received_at: '2026-12-10T22:40:00+06:00',
  customer: customer('C-1'),
  device_id: device,
  geo: 'Dhaka',
  success: true,
});

const transferEv = (
  sid: string,
  seq: number,
  amount: number,
  from = 'A-1',
  to = 'X-1',
  rail: 'NPSB' | 'INTERNAL' = 'NPSB',
): Event => ({
  session_id: sid,
  seq,
  type: 'TRANSFER',
  ts: '2026-12-10T23:20:00+06:00',
  received_at: '2026-12-10T23:20:00+06:00',
  customer: customer(from === 'A-1' ? 'C-1' : 'C-2'),
  account_id: from,
  amount,
  rail,
  device_id: 'D-1',
  geo: 'Dhaka',
  counterparty: { account_id: to, bank: 'B', name: 'N', first_seen: null },
});

const ack = (): HttpResult => ({
  status: 200,
  body: { ...ACK_RESPONSE, reason_codes: ['NONE'], matched_rules: [], actions: [] },
});

function shuffled<T>(items: T[], seed = 7): T[] {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

describe('SequencerService', () => {
  let sessions: SessionsService;
  let sequencer: SequencerService;
  let ledger: LedgerService;
  let log: string[];

  /** Stand-in for Decide: creates the session, runs the ledger, appends history. */
  const decide: SequencerProcessFn = async (event) => {
    log.push(`${event.session_id}:${event.seq}`);
    await Promise.resolve();

    if (event.type === 'SESSION_START') {
      sessions.create(event.session_id, event.config);
      sessions.appendHistory(event.session_id, event);
      return ack();
    }

    const state = sessions.get(event.session_id)!;
    if (event.type === 'TRANSFER') {
      const pre = ledger.precheck(event, sessions.snapshot(event.session_id)!);
      const outcome =
        pre.kind === 'EVALUATE'
          ? { decision: 'APPROVE' as const, reason_codes: ['NONE' as const], matched_rules: [], freeze: false }
          : {
              decision: 'DECLINE' as const,
              reason_codes: [pre.kind === 'ACCOUNT_FROZEN' ? ('ACCOUNT_FROZEN' as const) : ('INSUFFICIENT_FUNDS' as const)],
              matched_rules: [],
              freeze: false,
            };
      const body = ledger.apply(event, outcome, state);
      sessions.appendHistory(event.session_id, event);
      return { status: 200, body };
    }

    sessions.appendHistory(event.session_id, event);
    return ack();
  };

  const orderFor = (sid: string) =>
    log.filter((l) => l.startsWith(`${sid}:`)).map((l) => Number(l.split(':')[1]));

  const track = <T,>(p: Promise<T>) => {
    const t = { settled: false, value: undefined as T | undefined };
    void p.then((v) => {
      t.settled = true;
      t.value = v;
    });
    return t;
  };

  beforeEach(() => {
    sessions = new SessionsService(new StorageService());
    sequencer = new SequencerService(sessions);
    ledger = new LedgerService();
    log = [];
  });

  afterEach(() => {
    sequencer.onModuleDestroy();
    jest.useRealTimers();
  });

  it('processes sequential delivery and caches each response', async () => {
    await sequencer.submit(startEv('S'), decide);
    for (let seq = 2; seq <= 4; seq += 1) {
      expect((await sequencer.submit(loginEv('S', seq), decide)).status).toBe(200);
    }
    expect(orderFor('S')).toEqual([1, 2, 3, 4]);
    expect(sessions.get('S')!.next_expected_seq).toBe(5);
    expect(sessions.getHistory('S')!.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });

  it('restores seq order for reverse-order arrival and resolves every waiter', async () => {
    await sequencer.submit(startEv('S'), decide);
    const results = await Promise.all(
      [5, 4, 3, 2].map((seq) => sequencer.submit(loginEv('S', seq), decide)),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(orderFor('S')).toEqual([1, 2, 3, 4, 5]);
    expect(sequencer.stats('S')).toMatchObject({ pending: 0, timerActive: false, nextSeq: 6 });
    expect(sessions.get('S')!.pending.size).toBe(0);
  });

  it('waits for a late predecessor within the gap, without holding the queue', async () => {
    jest.useFakeTimers();
    await sequencer.submit(startEv('S'), decide);
    const p3 = track(sequencer.submit(loginEv('S', 3), decide));
    await jest.advanceTimersByTimeAsync(1000);
    expect(p3.settled).toBe(false);
    expect(sequencer.stats('S')!.timerActive).toBe(true);

    // a duplicate of an already finished event replays instantly while waiting
    expect((await sequencer.submit(startEv('S'), decide)).status).toBe(200);

    await sequencer.submit(loginEv('S', 2), decide);
    await jest.advanceTimersByTimeAsync(0);
    expect(p3.settled).toBe(true);
    expect(orderFor('S')).toEqual([1, 2, 3]);
    expect(sequencer.stats('S')).toMatchObject({ timerActive: false, pending: 0 });
  });

  it('uses config.gap_timeout_ms, skips the missing seq, and answers STALE_SEQ later', async () => {
    jest.useFakeTimers();
    await sequencer.submit(startEv('S', 777), decide);
    const p3 = track(sequencer.submit(loginEv('S', 3), decide));

    await jest.advanceTimersByTimeAsync(776);
    expect(p3.settled).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(p3.settled).toBe(true);
    expect(p3.value!.status).toBe(200);
    expect(orderFor('S')).toEqual([1, 3]);
    expect(sessions.get('S')!.abandoned_seqs.has(2)).toBe(true);

    const late = await sequencer.submit(loginEv('S', 2), decide);
    expect(late).toEqual({ status: 409, body: { error: 'STALE_SEQ' } });
    expect(orderFor('S')).toEqual([1, 3]);
    expect(sessions.getHistory('S')!.map((e) => e.seq)).toEqual([1, 3]);
    expect(sequencer.stats('S')).toMatchObject({ timerActive: false, pending: 0 });
  });

  it('skips several missing seqs at once and starts a fresh timer for the next gap', async () => {
    jest.useFakeTimers();
    await sequencer.submit(startEv('S', 500), decide);
    const p5 = track(sequencer.submit(loginEv('S', 5), decide));
    const p8 = track(sequencer.submit(loginEv('S', 8), decide));

    await jest.advanceTimersByTimeAsync(500);
    expect(p5.settled).toBe(true);
    expect(p8.settled).toBe(false);
    expect([...sessions.get('S')!.abandoned_seqs].sort((a, b) => a - b)).toEqual([2, 3, 4]);

    await jest.advanceTimersByTimeAsync(500);
    expect(p8.settled).toBe(true);
    expect(orderFor('S')).toEqual([1, 5, 8]);
  });

  it('coalesces simultaneous duplicates and conflicting payloads', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const slow: SequencerProcessFn = async (event) => {
      if (event.seq === 2) {
        calls += 1;
        await gate;
      }
      return decide(event);
    };

    await sequencer.submit(startEv('S'), slow);
    const a = sequencer.submit(loginEv('S', 2), slow);
    const b = sequencer.submit(loginEv('S', 2), slow);
    const conflict = await sequencer.submit(loginEv('S', 2, 'D-OTHER'), slow);
    expect(conflict).toEqual({ status: 409, body: { error: 'PAYLOAD_MISMATCH' } });

    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra).toEqual(rb);
    expect(calls).toBe(1);
    expect(orderFor('S')).toEqual([1, 2]);

    // after completion: replay the original, reject a conflicting payload
    expect(await sequencer.submit(loginEv('S', 2), slow)).toEqual(ra);
    expect((await sequencer.submit(loginEv('S', 2, 'D-OTHER'), slow)).status).toBe(409);
    expect(sessions.getHistory('S')).toHaveLength(2);
  });

  it('detects duplicates and conflicts of a buffered (future) seq', async () => {
    jest.useFakeTimers();
    await sequencer.submit(startEv('S'), decide);
    const first = track(sequencer.submit(loginEv('S', 3), decide));
    const dup = track(sequencer.submit(loginEv('S', 3), decide));
    expect((await sequencer.submit(loginEv('S', 3, 'D-X'), decide)).status).toBe(409);

    await sequencer.submit(loginEv('S', 2), decide);
    await jest.advanceTimersByTimeAsync(0);
    expect(first.settled && dup.settled).toBe(true);
    expect(first.value).toEqual(dup.value);
    expect(orderFor('S')).toEqual([1, 2, 3]);
  });

  it('consumes and caches a compilation failure (422) and replays it', async () => {
    let calls = 0;
    const proc: SequencerProcessFn = async (event) => {
      if (event.seq === 2) {
        calls += 1;
        return { status: 422, body: { error: 'COMPILATION_FAILED' } };
      }
      return decide(event);
    };
    await sequencer.submit(startEv('S'), proc);
    const first = await sequencer.submit(loginEv('S', 2), proc);
    expect(first).toEqual({ status: 422, body: { error: 'COMPILATION_FAILED' } });
    expect(await sequencer.submit(loginEv('S', 2), proc)).toEqual(first);
    expect(calls).toBe(1);
    expect((await sequencer.submit(loginEv('S', 3), proc)).status).toBe(200);
    expect(sessions.get('S')!.next_expected_seq).toBe(4);
  });

  it('does not consume the seq for invalid deliveries (thrown or 400)', async () => {
    let attempts = 0;
    const proc: SequencerProcessFn = async (event) => {
      if (event.seq === 2) {
        attempts += 1;
        if (attempts === 1) {
          throw new ApiError('INVALID_FIELD', 400);
        }
        if (attempts === 2) {
          return { status: 400, body: { error: 'UNKNOWN_ACCOUNT' } };
        }
      }
      return decide(event);
    };
    await sequencer.submit(startEv('S'), proc);
    await expect(sequencer.submit(loginEv('S', 2), proc)).rejects.toBeInstanceOf(ApiError);
    expect(sequencer.stats('S')).toMatchObject({ nextSeq: 2, pending: 0 });
    expect((await sequencer.submit(loginEv('S', 2), proc)).status).toBe(400);
    expect(sessions.getCachedResponse('S', 2)).toBeUndefined();
    expect((await sequencer.submit(loginEv('S', 2), proc)).status).toBe(200);
    expect(sessions.getHistory('S')!.map((e) => e.seq)).toEqual([1, 2]);
  });

  it('rejects events of an unknown session without creating state', async () => {
    const res = await sequencer.submit(loginEv('S-NONE', 2), decide);
    expect(res).toEqual({ status: 400, body: { error: 'UNKNOWN_SESSION' } });
    expect(sessions.has('S-NONE')).toBe(false);
    expect(log).toEqual([]);
  });

  it('drops a buffered delivery whose 8 s deadline passed before it ran', async () => {
    jest.useFakeTimers();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const proc: SequencerProcessFn = async (event) => {
      if (event.seq === 2) {
        await gate;
      }
      return decide(event);
    };
    await sequencer.submit(startEv('S'), proc);
    const p2 = sequencer.submit(loginEv('S', 2), proc);
    const p3 = sequencer.submit(loginEv('S', 3), proc);
    const expired = expect(p3).rejects.toThrow('deadline');

    await jest.advanceTimersByTimeAsync(9000);
    release();
    expect((await p2).status).toBe(200);
    await expired;
    expect(orderFor('S')).toEqual([1, 2]);
    expect(sessions.getHistory('S')!.map((e) => e.seq)).toEqual([1, 2]);
  });

  describe('concurrency', () => {
    it('handles a burst of 30 shuffled concurrent transfers with exactly-once money effects', async () => {
      await sequencer.submit(startEv('S', 1500, 5_000), decide);
      const seqs = shuffled(Array.from({ length: 30 }, (_, i) => i + 2));
      const began = Date.now();
      const started = new Map<number, number>();
      const results = await Promise.all(
        seqs.map((seq) => {
          started.set(seq, Date.now());
          return sequencer.submit(transferEv('S', seq, 1_000), decide);
        }),
      );
      const elapsed = Date.now() - began;
      console.info(`[latency] 30 concurrent shuffled requests settled in ${elapsed} ms`);

      const bySeq = new Map(seqs.map((seq, i) => [seq, results[i]]));
      expect(orderFor('S')).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
      for (let seq = 2; seq <= 31; seq += 1) {
        const body = bySeq.get(seq)!.body as { decision: string; reason_codes: string[] };
        if (seq <= 6) {
          expect(body.decision).toBe('APPROVE');
        } else {
          expect(body.decision).toBe('DECLINE');
          expect(body.reason_codes).toEqual(['INSUFFICIENT_FUNDS']);
        }
      }
      expect(sessions.getAccount('S', 'A-1')!.balance).toBe(0);
      expect(sessions.getHistory('S')).toHaveLength(31);
      expect(elapsed).toBeLessThan(2000);
      expect(sequencer.stats('S')).toMatchObject({ pending: 0, timerActive: false });
    });

    it('keeps INTERNAL cross-account transfers consistent under concurrency', async () => {
      await sequencer.submit(startEv('S', 1500, 10_000), decide);
      const seqs = shuffled(Array.from({ length: 20 }, (_, i) => i + 2), 3);
      await Promise.all(
        seqs.map((seq) =>
          sequencer.submit(
            seq % 2 === 0
              ? transferEv('S', seq, 700, 'A-1', 'A-2', 'INTERNAL')
              : transferEv('S', seq, 300, 'A-2', 'A-1', 'INTERNAL'),
            decide,
          ),
        ),
      );
      const a1 = sessions.getAccount('S', 'A-1')!.balance;
      const a2 = sessions.getAccount('S', 'A-2')!.balance;
      // 10 transfers of 700 A-1→A-2 and 10 of 300 A-2→A-1
      expect(a1).toBe(10_000 - 7_000 + 3_000);
      expect(a2).toBe(10_000 + 7_000 - 3_000);
      expect(a1 + a2).toBe(20_000);
    });

    it('runs independent sessions concurrently and a stalled gap never blocks another session', async () => {
      jest.useFakeTimers();
      await sequencer.submit(startEv('S-GAP', 5000), decide);
      const blocked = track(sequencer.submit(loginEv('S-GAP', 3), decide));

      const ids = ['S-1', 'S-2', 'S-3', 'S-4'];
      await Promise.all(ids.map((id) => sequencer.submit(startEv(id), decide)));
      const all = await Promise.all(
        shuffled(
          ids.flatMap((id) => Array.from({ length: 10 }, (_, i) => ({ id, seq: i + 2 }))),
          11,
        ).map(({ id, seq }) => sequencer.submit(loginEv(id, seq), decide)),
      );
      expect(all.every((r) => r.status === 200)).toBe(true);
      for (const id of ids) {
        expect(orderFor(id)).toEqual(Array.from({ length: 11 }, (_, i) => i + 1));
        expect(sessions.getHistory(id)).toHaveLength(11);
      }
      expect(blocked.settled).toBe(false);

      await jest.advanceTimersByTimeAsync(5000);
      expect(blocked.settled).toBe(true);
      expect(sequencer.stats('S-GAP')).toMatchObject({ timerActive: false, pending: 0 });
    });

    it('uses each session\'s own gap_timeout_ms', async () => {
      jest.useFakeTimers();
      await sequencer.submit(startEv('S-FAST', 200), decide);
      await sequencer.submit(startEv('S-SLOW', 900), decide);
      const fast = track(sequencer.submit(loginEv('S-FAST', 3), decide));
      const slow = track(sequencer.submit(loginEv('S-SLOW', 3), decide));
      await jest.advanceTimersByTimeAsync(200);
      expect(fast.settled).toBe(true);
      expect(slow.settled).toBe(false);
      await jest.advanceTimersByTimeAsync(700);
      expect(slow.settled).toBe(true);
    });
  });
});
