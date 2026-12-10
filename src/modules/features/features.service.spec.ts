import { FeaturesService } from './features.service';
import {
  buildFeatureCoverageMatrix,
  unimplementedOfficialFeatures,
} from './coverage-matrix';
import { FEATURE_REGISTRY } from './registry/feature-registry';
import {
  beneficiaryAdd,
  cardTxn,
  login,
  simSwap,
  snapshotWith,
  transfer,
} from './test-helpers';

describe('FeaturesService', () => {
  const service = new FeaturesService();

  describe('coverage matrix', () => {
    it('implements every official built-in and f.* keyword', () => {
      const missing = unimplementedOfficialFeatures();
      expect(missing).toEqual([]);
      expect(FEATURE_REGISTRY.length).toBe(
        buildFeatureCoverageMatrix().filter((row) => row.kind === 'feature')
          .length,
      );
      expect(FEATURE_REGISTRY.length).toBe(49);
    });
  });

  describe('built-in facts', () => {
    it('resolves money-out builtins with pre-event balance and Dhaka hour', () => {
      const current = transfer({
        seq: 10,
        ts: '2026-12-10T23:20:00+06:00',
        amount: 15_000,
        geo: 'Dhaka',
      });
      const snapshot = snapshotWith([], { balance: 77_000 });
      const facts = service.resolve(current, snapshot, [
        'account.balance',
        'txn.hour',
        'txn.geo_is_home',
        'txn.amount_pct_of_monthly_avg',
      ]);

      expect(facts['account.balance']).toBe(77_000);
      expect(facts['txn.hour']).toBe(23);
      expect(facts['txn.geo_is_home']).toBe(false);
      expect(facts['txn.amount_pct_of_monthly_avg']).toBe(50);
    });

    it('marks geo_is_home missing on money-out without geo', () => {
      const current = cardTxn({ seq: 2, ts: '2026-12-10T23:00:00+06:00' });
      const facts = service.resolve(current, snapshotWith([]), [
        'txn.geo_is_home',
      ]);
      expect(facts['txn.geo_is_home']).toBeNull();
    });

    it('resolves transfer counterparty builtins', () => {
      const history = [
        beneficiaryAdd({
          seq: 1,
          ts: '2026-12-10T22:00:00+06:00',
          account_id: 'X-9',
        }),
      ];
      const current = transfer({
        seq: 5,
        ts: '2026-12-10T23:00:00+06:00',
        first_seen: '2026-12-08',
        counterparty: 'X-9',
      });
      const snapshot = snapshotWith(history, { fraud: ['X-9'] });
      const facts = service.resolve(current, snapshot, [
        'counterparty.is_new',
        'counterparty.first_seen_days',
        'counterparty.confirmed_fraud',
        'counterparty.mins_since_beneficiary_add',
      ]);

      expect(facts['counterparty.is_new']).toBe(false);
      expect(facts['counterparty.first_seen_days']).toBe(2);
      expect(facts['counterparty.confirmed_fraud']).toBe(true);
      expect(facts['counterparty.mins_since_beneficiary_add']).toBe(60);
    });

    it('returns missing counterparty builtins on non-TRANSFER', () => {
      const current = login({
        seq: 1,
        ts: '2026-12-10T22:00:00+06:00',
        success: true,
      });
      const facts = service.resolve(current, snapshotWith([]), [
        'counterparty.is_new',
        'account.balance',
      ]);
      expect(facts['counterparty.is_new']).toBeNull();
      expect(facts['account.balance']).toBeNull();
    });
  });

  describe('historical features', () => {
    it('counts OUT in an inclusive window and excludes current by default', () => {
      const history = [
        // Outside: just before the 10-minute window start.
        transfer({ seq: 1, ts: '2026-12-10T22:59:59+06:00' }),
        // Inclusive start of [23:00, 23:10].
        transfer({ seq: 2, ts: '2026-12-10T23:00:00+06:00' }),
        transfer({ seq: 3, ts: '2026-12-10T23:05:00+06:00' }),
        transfer({ seq: 4, ts: '2026-12-10T23:09:00+06:00' }),
      ];
      const current = transfer({ seq: 5, ts: '2026-12-10T23:10:00+06:00' });
      const facts = service.resolve(current, snapshotWith(history), [
        'f.out_count_10m',
      ]);
      // Current excluded; three history events inside the window.
      expect(facts['f.out_count_10m']).toBe(3);
    });

    it('includes the current event only when the registry says so', () => {
      const history = [
        transfer({ seq: 1, ts: '2026-12-10T23:00:00+06:00', amount: 100 }),
      ];
      const current = transfer({
        seq: 2,
        ts: '2026-12-10T23:10:00+06:00',
        amount: 50,
      });
      const snapshot = snapshotWith(history);
      const without = service.resolve(current, snapshot, ['f.out_sum_30m']);
      const withCurrent = service.resolve(current, snapshot, [
        'f.out_sum_30m_inc',
      ]);
      expect(without['f.out_sum_30m']).toBe(100);
      expect(withCurrent['f.out_sum_30m_inc']).toBe(150);
    });

    it('returns zero vs missing correctly', () => {
      const current = transfer({ seq: 1, ts: '2026-12-10T23:00:00+06:00' });
      const facts = service.resolve(current, snapshotWith([]), [
        'f.out_count_10m',
        'f.tr_max_60m',
        'f.mins_since_sim_swap',
      ]);
      expect(facts['f.out_count_10m']).toBe(0);
      expect(facts['f.tr_max_60m']).toBeNull();
      expect(facts['f.mins_since_sim_swap']).toBeNull();
    });

    it('returns missing when the current key is absent', () => {
      const current = login({
        seq: 2,
        ts: '2026-12-10T23:00:00+06:00',
        success: true,
      });
      // LOGIN has no account_id → out_count missing.
      const facts = service.resolve(current, snapshotWith([]), [
        'f.out_count_10m',
      ]);
      expect(facts['f.out_count_10m']).toBeNull();
    });

    it('does not match other accounts or devices', () => {
      const history = [
        transfer({
          seq: 1,
          ts: '2026-12-10T22:55:00+06:00',
          account_id: 'A-2',
          customer_id: 'C-2',
        }),
        login({
          seq: 2,
          ts: '2026-12-10T22:56:00+06:00',
          success: false,
          device_id: 'D-other',
        }),
      ];
      const current = transfer({ seq: 3, ts: '2026-12-10T23:00:00+06:00' });
      const facts = service.resolve(current, snapshotWith(history), [
        'f.out_count_10m',
        'f.dev_fail_30m',
      ]);
      expect(facts['f.out_count_10m']).toBe(0);
      // Current transfer has device_id D-1; history fail is on D-other.
      expect(facts['f.dev_fail_30m']).toBe(0);
    });

    it('uses seq for latest even when timestamps are non-monotonic', () => {
      const history = [
        transfer({
          seq: 1,
          ts: '2026-12-10T23:05:00+06:00',
          memo: 'later-ts-earlier-seq',
        }),
        transfer({
          seq: 2,
          ts: '2026-12-10T23:00:00+06:00',
          memo: 'earlier-ts-later-seq',
        }),
      ];
      const current = transfer({ seq: 3, ts: '2026-12-10T23:10:00+06:00' });
      const facts = service.resolve(current, snapshotWith(history), [
        'f.last_memo',
      ]);
      expect(facts['f.last_memo']).toBe('earlier-ts-later-seq');
    });

    it('floors minutes since and keeps history across ruleset updates', () => {
      const history = [
        simSwap({ seq: 1, ts: '2026-12-10T22:00:00+06:00' }),
        // RULES_UPDATE is not in history for features unless processed —
        // history already contains pre-update events only.
        login({
          seq: 2,
          ts: '2026-12-10T22:30:00+06:00',
          success: false,
        }),
      ];
      const current = transfer({
        seq: 10,
        ts: '2026-12-10T23:00:30+06:00',
      });
      const facts = service.resolve(current, snapshotWith(history), [
        'f.mins_since_sim_swap',
        'f.failed_logins_45m',
      ]);
      // 60 minutes and 30 seconds → floor 60.
      expect(facts['f.mins_since_sim_swap']).toBe(60);
      expect(facts['f.failed_logins_45m']).toBe(1);
    });

    it('counts distinct values with strict types and +current', () => {
      const history = [
        transfer({
          seq: 1,
          ts: '2026-12-10T22:50:00+06:00',
          account_id: 'A-1',
          counterparty: 'X-1',
        }),
        transfer({
          seq: 2,
          ts: '2026-12-10T22:55:00+06:00',
          account_id: 'A-2',
          customer_id: 'C-2',
          counterparty: 'X-1',
        }),
      ];
      const current = transfer({
        seq: 3,
        ts: '2026-12-10T23:00:00+06:00',
        account_id: 'A-1',
        counterparty: 'X-1',
      });
      const facts = service.resolve(current, snapshotWith(history), [
        'f.senders_15m',
      ]);
      // Distinct senders A-1 (history+current) and A-2.
      expect(facts['f.senders_15m']).toBe(2);
    });

    it('handles Dhaka calendar midnight for first_seen_days', () => {
      // 00:30 Dhaka on Dec 11.
      const current = transfer({
        seq: 1,
        ts: '2026-12-11T00:30:00+06:00',
        first_seen: '2026-12-10',
      });
      const facts = service.resolve(current, snapshotWith([]), [
        'counterparty.first_seen_days',
      ]);
      expect(facts['counterparty.first_seen_days']).toBe(1);
    });

    it('resolves unknown facts as null and event paths when requested', () => {
      const current = transfer({
        seq: 1,
        ts: '2026-12-10T23:00:00+06:00',
        amount: 42,
      });
      const facts = service.resolve(current, snapshotWith([]), [
        'f.not_a_real_feature',
        'event.amount',
        'event.memo',
      ]);
      expect(facts['f.not_a_real_feature']).toBeNull();
      expect(facts['event.amount']).toBe(42);
      expect(facts['event.memo']).toBeNull();
    });
  });

  describe('benchmark smoke', () => {
    it('resolves a full registry request under a tight budget', () => {
      const history = Array.from({ length: 40 }, (_, index) =>
        transfer({
          seq: index + 1,
          ts: `2026-12-10T22:${String(index).padStart(2, '0')}:00+06:00`,
          amount: 1000 + index,
        }),
      );
      const current = transfer({ seq: 50, ts: '2026-12-10T23:30:00+06:00' });
      const snapshot = snapshotWith(history);
      const keywords = FEATURE_REGISTRY.map((row) => row.keyword);

      const started = Date.now();
      const facts = service.resolve(current, snapshot, keywords);
      const elapsed = Date.now() - started;

      expect(Object.keys(facts)).toHaveLength(keywords.length);
      expect(elapsed).toBeLessThan(100);
    });
  });
});
