/**
 * Independent synthetic night builders — not derived from Night 0 expected bodies.
 */

export interface CustomerFixture {
  id: string;
  segment: string;
  age_band: string;
  account_age_days: number;
  last_active_days: number;
  avg_monthly_out: number;
  home_geo: string;
}

export const CUSTOMER_A: CustomerFixture = {
  id: 'C-SYN-A',
  segment: 'BUSINESS',
  age_band: '36-45',
  account_age_days: 400,
  last_active_days: 2,
  avg_monthly_out: 25_000,
  home_geo: 'Chittagong',
};

export const CUSTOMER_B: CustomerFixture = {
  id: 'C-SYN-B',
  segment: 'STUDENT',
  age_band: '18-25',
  account_age_days: 30,
  last_active_days: 0,
  avg_monthly_out: 5_000,
  home_geo: 'Dhaka',
};

export function envelope(
  sessionId: string,
  seq: number,
  type: string,
  ts: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    session_id: sessionId,
    seq,
    type,
    ts,
    received_at: ts,
    ...extra,
  };
}

export function sessionStart(
  sessionId: string,
  options: {
    holdCapacity?: number;
    gapTimeoutMs?: number;
    accounts?: Array<{
      account_id: string;
      customer_id: string;
      balance: number;
    }>;
    rulesVersion?: string;
    rules?: Array<{
      id: string;
      priority: number;
      enabled: boolean;
      text: string;
    }>;
    defaultDecision?: 'APPROVE' | 'HOLD' | 'DECLINE';
  } = {},
): Record<string, unknown> {
  const accounts = options.accounts ?? [
    { account_id: 'A-SYN-1', customer_id: CUSTOMER_A.id, balance: 80_000 },
    { account_id: 'A-SYN-2', customer_id: CUSTOMER_B.id, balance: 40_000 },
  ];

  return envelope(sessionId, 1, 'SESSION_START', '2026-11-01T21:00:00+06:00', {
    config: {
      night_start: '2026-11-01T21:00:00+06:00',
      night_end: '2026-11-02T05:00:00+06:00',
      hold_capacity_per_hour: options.holdCapacity ?? 2,
      gap_timeout_ms: options.gapTimeoutMs ?? 80,
      accounts,
      rules: {
        version: options.rulesVersion ?? 'R-SYN-1',
        default: {
          decision: options.defaultDecision ?? 'APPROVE',
          reason: 'NONE',
        },
        rules: options.rules ?? [],
      },
    },
  });
}

/** Deterministically compilable high-amount decline/freeze rule. */
export const RULE_HIGH_AMOUNT_DECLINE = {
  id: 'R-SYN-HIGH',
  priority: 10,
  enabled: true,
  text: "Decline it as mule activity and freeze the account when the amount is at least 20000 Taka, and don't check any further rules.",
};

/** Deterministically compilable hold rule with lower priority number (evaluates first). */
export const RULE_HOLD_AMOUNT = {
  id: 'R-SYN-HOLD',
  priority: 5,
  enabled: true,
  text: 'Hold it for the analysts as an account takeover when the amount is at least 10000 Taka, and keep checking the rest.',
};

export function transferEvent(
  sessionId: string,
  seq: number,
  ts: string,
  opts: {
    customer?: CustomerFixture;
    accountId?: string;
    amount: number;
    rail?: string;
    deviceId?: string;
    geo?: string;
    counterparty?: string;
    firstSeen?: string | null;
    memo?: string | null;
  },
): Record<string, unknown> {
  const customer = opts.customer ?? CUSTOMER_A;
  return envelope(sessionId, seq, 'TRANSFER', ts, {
    customer,
    account_id: opts.accountId ?? 'A-SYN-1',
    amount: opts.amount,
    rail: opts.rail ?? 'INTERNAL',
    device_id: opts.deviceId ?? 'D-SYN-1',
    geo: opts.geo ?? customer.home_geo,
    counterparty: {
      account_id: opts.counterparty ?? 'A-SYN-2',
      bank: 'Nexus Bank',
      name: 'Peer',
      first_seen: opts.firstSeen === undefined ? null : opts.firstSeen,
    },
    ...(opts.memo !== undefined ? { memo: opts.memo } : {}),
  });
}

export function loginEvent(
  sessionId: string,
  seq: number,
  ts: string,
  opts: {
    customer?: CustomerFixture;
    deviceId?: string;
    geo?: string;
    success: boolean;
  },
): Record<string, unknown> {
  const customer = opts.customer ?? CUSTOMER_A;
  return envelope(sessionId, seq, 'LOGIN', ts, {
    customer,
    device_id: opts.deviceId ?? 'D-SYN-1',
    geo: opts.geo ?? customer.home_geo,
    success: opts.success,
  });
}

export function analystVerdict(
  sessionId: string,
  seq: number,
  ts: string,
  refSeq: number,
  verdict: 'FRAUD' | 'LEGIT',
): Record<string, unknown> {
  return envelope(sessionId, seq, 'ANALYST_VERDICT', ts, {
    ref_seq: refSeq,
    verdict,
  });
}

export function rulesUpdate(
  sessionId: string,
  seq: number,
  ts: string,
  version: string,
  rules: Array<{
    id: string;
    priority: number;
    enabled: boolean;
    text: string;
  }>,
): Record<string, unknown> {
  return envelope(sessionId, seq, 'RULES_UPDATE', ts, {
    rules: {
      version,
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules,
    },
  });
}
