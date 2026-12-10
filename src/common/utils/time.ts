/**
 * Timestamp helpers.
 *
 * The grader sends whole-second Bangladesh time (`YYYY-MM-DDTHH:MM:SS+06:00`).
 * Two clocks matter:
 *
 * - the **Dhaka wall clock** — `txn.hour` and the hold-capacity buckets are
 *   Dhaka local, independent of the offset the grader happens to send;
 * - **elapsed time** — the "N minutes before this event" windows are real
 *   durations, so they are computed on absolute instants.
 */

/** Bangladesh Standard Time, UTC+06:00. */
export const DHAKA_OFFSET_MINUTES = 6 * 60;
export const DHAKA_OFFSET_MS = DHAKA_OFFSET_MINUTES * 60 * 1000;

const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/** True when `value` is a syntactically valid timestamp string. */
export function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !TIMESTAMP_PATTERN.test(value)) {
    return false;
  }

  return !Number.isNaN(Date.parse(value));
}

/**
 * Parses a grader timestamp into epoch milliseconds.
 *
 * Returns `null` for an unparseable value so callers can answer
 * `400 INVALID_FIELD` instead of silently computing a wrong instant.
 */
export function parseTimestamp(value: unknown): number | null {
  if (!isValidTimestamp(value)) {
    return null;
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * The hour a Dhaka clock showed at the given instant, 0–23.
 *
 * Used for `txn.hour` and for bucketing holds into analyst capacity hours.
 */
export function dhakaHour(epochMs: number): number {
  const shifted = new Date(epochMs + DHAKA_OFFSET_MS);
  return shifted.getUTCHours();
}

/**
 * The Dhaka calendar date (YYYY-MM-DD) of the given instant.
 *
 * Used for `counterparty.first_seen_days`, which counts on a Dhaka calendar.
 */
export function dhakaCalendarDate(epochMs: number): string {
  const shifted = new Date(epochMs + DHAKA_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Whole days between a `YYYY-MM-DD` date and the Dhaka calendar date of
 * `epochMs`. Negative when the date is in the future.
 */
export function daysSinceDhakaDate(date: string, epochMs: number): number {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed)) {
    return 0;
  }

  const current = Date.parse(`${dhakaCalendarDate(epochMs)}T00:00:00Z`);
  return Math.floor((current - parsed) / 86_400_000);
}

/** The Dhaka hour bucket key used for hold capacity (`YYYY-MM-DDTHH`). */
export function dhakaHourBucket(epochMs: number): string {
  const shifted = new Date(epochMs + DHAKA_OFFSET_MS);
  return `${shifted.toISOString().slice(0, 13)}`;
}

/**
 * Whole minutes from `fromEpochMs` to `toEpochMs`, floored (RL §1.6).
 * Negative when `from` is after `to`.
 */
export function elapsedWholeMinutes(
  fromEpochMs: number,
  toEpochMs: number,
): number {
  return Math.floor((toEpochMs - fromEpochMs) / 60_000);
}

/**
 * Inclusive window [t − W minutes, t] on absolute instants (RL §1.6).
 */
export function isInInclusiveWindow(
  pastEpochMs: number,
  currentEpochMs: number,
  windowMinutes: number,
): boolean {
  const start = currentEpochMs - windowMinutes * 60_000;
  return pastEpochMs >= start && pastEpochMs <= currentEpochMs;
}
