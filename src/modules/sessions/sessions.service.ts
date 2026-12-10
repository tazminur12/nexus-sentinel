import { Injectable } from '@nestjs/common';

import type { SessionConfig } from '../../common/types/event.types';

/**
 * Session lifecycle.
 *
 * One session is one simulated night. `SESSION_START` creates it with its
 * config and accounts, `SESSION_END` closes it. Nights are fully isolated:
 * nothing carries over from one night to another (Problem Statement §5).
 *
 * Phase 01 prepares the seam only — no session is created yet.
 */
@Injectable()
export class SessionsService {
  /**
   * Starts a night with the configuration the grader supplied.
   *
   * Throws until the session layer lands in Phase 02.
   */
  start(_sessionId: string, _config: SessionConfig): never {
    throw new Error('Session lifecycle is not implemented yet (Phase 02).');
  }
}
