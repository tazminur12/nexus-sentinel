import {
  daysSinceDhakaDate,
  dhakaCalendarDate,
  dhakaHour,
  dhakaHourBucket,
  elapsedWholeMinutes,
  isInInclusiveWindow,
  isValidTimestamp,
  parseTimestamp,
} from './time';

describe('time utilities', () => {
  describe('isValidTimestamp', () => {
    it('accepts the format the grader sends', () => {
      expect(isValidTimestamp('2026-12-10T22:30:00+06:00')).toBe(true);
    });

    it('rejects a malformed timestamp', () => {
      expect(isValidTimestamp('2026-12-10 22:30:00')).toBe(false);
      expect(isValidTimestamp('2026-12-10T22:30:00')).toBe(false);
      expect(isValidTimestamp('not-a-date')).toBe(false);
    });

    it('rejects a non-string', () => {
      expect(isValidTimestamp(12345)).toBe(false);
      expect(isValidTimestamp(null)).toBe(false);
    });
  });

  describe('parseTimestamp', () => {
    it('returns epoch milliseconds for a valid timestamp', () => {
      expect(parseTimestamp('2026-12-10T16:30:00Z')).toBe(
        Date.parse('2026-12-10T16:30:00Z'),
      );
    });

    it('returns null for an invalid timestamp', () => {
      expect(parseTimestamp('nope')).toBeNull();
    });
  });

  describe('dhakaHour', () => {
    it('reports the hour a Dhaka clock showed', () => {
      // 22:30 in Dhaka (UTC+06:00) is 16:30 UTC.
      expect(dhakaHour(Date.parse('2026-12-10T16:30:00Z'))).toBe(22);
    });

    it('rolls over past midnight in Dhaka', () => {
      // 01:00 in Dhaka on the 11th is 19:00 UTC on the 10th.
      expect(dhakaHour(Date.parse('2026-12-10T19:00:00Z'))).toBe(1);
    });
  });

  describe('dhakaCalendarDate', () => {
    it('uses the Dhaka calendar day, not the UTC one', () => {
      expect(dhakaCalendarDate(Date.parse('2026-12-10T19:00:00Z'))).toBe(
        '2026-12-11',
      );
    });
  });

  describe('daysSinceDhakaDate', () => {
    it('counts whole Dhaka calendar days', () => {
      const now = Date.parse('2026-12-10T16:30:00Z');
      expect(daysSinceDhakaDate('2026-12-08', now)).toBe(2);
    });

    it('is zero for the same day', () => {
      const now = Date.parse('2026-12-10T16:30:00Z');
      expect(daysSinceDhakaDate('2026-12-10', now)).toBe(0);
    });
  });

  describe('dhakaHourBucket', () => {
    it('buckets events by their Dhaka hour', () => {
      expect(dhakaHourBucket(Date.parse('2026-12-10T16:30:00Z'))).toBe(
        '2026-12-10T22',
      );
    });
  });

  describe('elapsedWholeMinutes', () => {
    it('floors partial minutes', () => {
      const from = Date.parse('2026-12-10T16:00:00Z');
      const to = Date.parse('2026-12-10T16:01:30Z');
      expect(elapsedWholeMinutes(from, to)).toBe(1);
    });
  });

  describe('isInInclusiveWindow', () => {
    it('includes both endpoints', () => {
      const t = Date.parse('2026-12-10T17:00:00Z');
      const start = t - 10 * 60_000;
      expect(isInInclusiveWindow(start, t, 10)).toBe(true);
      expect(isInInclusiveWindow(t, t, 10)).toBe(true);
      expect(isInInclusiveWindow(start - 1, t, 10)).toBe(false);
    });
  });
});
