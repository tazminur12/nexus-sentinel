/**
 * Session-ID remapping for practice runs against long-lived servers.
 * Never mutates the on-disk Night 0 fixture — clones in memory only.
 */

export function generatePracticeSessionId(now = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `P-${now}-${rand}`;
}

/**
 * Deep-clone deliveries and rewrite every `session_id` to `sessionId`.
 * Sequence numbers, refs, timings, and expected bodies are preserved.
 */
export function remapPracticeSessionIds<
  T extends { event: Record<string, unknown> },
>(deliveries: readonly T[], sessionId: string): T[] {
  return deliveries.map((delivery) => {
    const cloned = structuredClone(delivery) as T;
    cloned.event.session_id = sessionId;
    return cloned;
  });
}

export function parsePracticeArgs(argv: string[]): {
  baseUrl: string;
  remapSession: boolean;
  sessionId: string | null;
} {
  let baseUrl = 'http://127.0.0.1:3000';
  let remapSession = false;
  let sessionId: string | null = null;

  for (let index = 2; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--remap-session') {
      remapSession = true;
      continue;
    }
    if (arg.startsWith('--session-id=')) {
      sessionId = arg.slice('--session-id='.length);
      remapSession = true;
      continue;
    }
    if (arg === '--session-id') {
      sessionId = argv[index + 1] ?? null;
      remapSession = true;
      index += 1;
      continue;
    }
    if (!arg.startsWith('-')) {
      baseUrl = arg.replace(/\/$/, '');
    }
  }

  // Remote hosts default to remapping so fixture S-014 cannot collide.
  if (!remapSession && !isLocalBaseUrl(baseUrl)) {
    remapSession = true;
  }

  return { baseUrl, remapSession, sessionId };
}

export function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname;
    return (
      host === '127.0.0.1' ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1'
    );
  } catch {
    return false;
  }
}
