import { Injectable } from '@nestjs/common';

import type { StorageServiceContract } from '../../common/contracts';
import type { SessionState } from '../../common/types/session.types';

/**
 * Registry of live nights, keyed by `session_id`.
 *
 * Nights run in parallel (PS §6) and are fully isolated. This registry is the
 * single place that keeps them apart. No database, no Redis.
 */
@Injectable()
export class StorageService implements StorageServiceContract {
  private readonly sessions = new Map<string, SessionState>();

  get(sessionId: string): SessionState | undefined {
    return this.sessions.get(sessionId);
  }

  create(sessionId: string, initial: SessionState): SessionState {
    if (this.sessions.has(sessionId)) {
      throw new Error(`Session already exists: ${sessionId}`);
    }

    this.sessions.set(sessionId, initial);
    return initial;
  }

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  remove(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  get size(): number {
    return this.sessions.size;
  }
}
