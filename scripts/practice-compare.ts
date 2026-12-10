/**
 * Scored-field comparison helpers for the Night 0 practice runner.
 * `explanation` is required on money events but never scored (PS §8.2).
 */

export const SCORED_KEYS = [
  'decision',
  'reason_codes',
  'matched_rules',
  'actions',
  'balance_after',
  'facts',
  'error',
] as const;

export type ScoredKey = (typeof SCORED_KEYS)[number];

export interface FieldMismatch {
  field: string;
  expected: unknown;
  actual: unknown;
}

export interface DeliveryCompareResult {
  ok: boolean;
  statusMatch: boolean;
  mismatches: FieldMismatch[];
}

export function compareDelivery(
  expectedStatus: number,
  expectedBody: Record<string, unknown>,
  actualStatus: number,
  actualBody: Record<string, unknown>,
): DeliveryCompareResult {
  const mismatches: FieldMismatch[] = [];
  const statusMatch = actualStatus === expectedStatus;

  if (!statusMatch) {
    mismatches.push({
      field: 'http_status',
      expected: expectedStatus,
      actual: actualStatus,
    });
  }

  for (const key of SCORED_KEYS) {
    if (!(key in expectedBody)) {
      continue;
    }

    const expected = expectedBody[key];
    const actual = actualBody[key];

    if (key === 'facts') {
      if (!factsEqual(expected, actual)) {
        mismatches.push({ field: key, expected, actual });
      }
      continue;
    }

    if (!stableEqual(expected, actual)) {
      mismatches.push({ field: key, expected, actual });
    }
  }

  // Unexpected error body on a success expectation.
  if (
    expectedStatus === 200 &&
    actualBody &&
    typeof actualBody === 'object' &&
    'error' in actualBody &&
    !('error' in expectedBody)
  ) {
    mismatches.push({
      field: 'error',
      expected: undefined,
      actual: actualBody.error,
    });
  }

  return {
    ok: mismatches.length === 0,
    statusMatch,
    mismatches,
  };
}

/** Facts are graded per keyword; object key order is not scored. */
export function factsEqual(expected: unknown, actual: unknown): boolean {
  if (expected === undefined && actual === undefined) {
    return true;
  }
  if (
    expected === null ||
    actual === null ||
    typeof expected !== 'object' ||
    typeof actual !== 'object' ||
    Array.isArray(expected) ||
    Array.isArray(actual)
  ) {
    return stableEqual(expected, actual);
  }

  const left = expected as Record<string, unknown>;
  const right = actual as Record<string, unknown>;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();

  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  for (let index = 0; index < leftKeys.length; index += 1) {
    if (leftKeys[index] !== rightKeys[index]) {
      return false;
    }
    if (!stableEqual(left[leftKeys[index]], right[rightKeys[index]])) {
      return false;
    }
  }

  return true;
}

export function stableEqual(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
    .join(',')}}`;
}
