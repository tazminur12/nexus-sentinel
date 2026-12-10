import { Injectable } from '@nestjs/common';

import { SessionStore } from './session.store';

/**
 * Registry of the live nights, keyed by `session_id`.
 *
 * Nights run in parallel (Problem Statement §6: "several of your nights run
 * at the same time") and are fully isolated. This registry is the single
 * place that keeps them apart.
 */
@Injectable()
export class StorageService {
  private readonly sessions = new Map<string, SessionStore>();

  /** The store of `sessionId`, created on first use. */
  getOrCreate(sessionId: string): SessionStore {
    let store = this.sessions.get(sessionId);

    if (!store) {
      store = new SessionStore();
      this.sessions.set(sessionId, store);
    }

    return store;
  }

  /** The store of `sessionId`, if the night already exists. */
  get(sessionId: string): SessionStore | undefined {
    return this.sessions.get(sessionId);
  }

  /** True when the night has been started. */
  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  /** Drops a night and everything it holds. */
  remove(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  /** The number of live nights. */
  get size(): number {
    return this.sessions.size;
  }
}
