import {
  generatePracticeSessionId,
  isLocalBaseUrl,
  parsePracticeArgs,
  remapPracticeSessionIds,
} from './practice-session';

describe('practice-session remapping', () => {
  it('generates unique practice session ids', () => {
    const left = generatePracticeSessionId(1);
    const right = generatePracticeSessionId(2);
    expect(left).toMatch(/^P-/);
    expect(left).not.toBe(right);
  });

  it('remaps session_id without altering seq or expected bodies', () => {
    const deliveries = [
      {
        event: { session_id: 'S-014', seq: 1, type: 'SESSION_START' },
        status: 200,
        body: { decision: 'ACK' },
      },
      {
        event: { session_id: 'S-014', seq: 6, type: 'TRANSFER' },
        status: 200,
        body: { decision: 'HOLD', balance_after: 1 },
      },
    ];

    const remapped = remapPracticeSessionIds(deliveries, 'P-TEST-1');
    expect(remapped[0].event.session_id).toBe('P-TEST-1');
    expect(remapped[1].event.session_id).toBe('P-TEST-1');
    expect(remapped[0].event.seq).toBe(1);
    expect(remapped[1].event.seq).toBe(6);
    expect(remapped[1].body).toEqual({ decision: 'HOLD', balance_after: 1 });
    expect(deliveries[0].event.session_id).toBe('S-014');
  });

  it('defaults remap for remote URLs and not for localhost', () => {
    expect(
      parsePracticeArgs(['node', 'run-practice.ts', 'http://127.0.0.1:3000'])
        .remapSession,
    ).toBe(false);
    expect(
      parsePracticeArgs([
        'node',
        'run-practice.ts',
        'https://nexus-sentinel-api-production.up.railway.app',
      ]).remapSession,
    ).toBe(true);
    expect(isLocalBaseUrl('https://example.com')).toBe(false);
  });

  it('honours --session-id and --remap-session flags', () => {
    const parsed = parsePracticeArgs([
      'node',
      'run-practice.ts',
      'http://127.0.0.1:3000',
      '--session-id',
      'P-FIXED',
    ]);
    expect(parsed.remapSession).toBe(true);
    expect(parsed.sessionId).toBe('P-FIXED');
  });
});
