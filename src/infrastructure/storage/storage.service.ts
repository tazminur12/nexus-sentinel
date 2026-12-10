import { Injectable } from '@nestjs/common';

import type { StorageServiceContract } from '../../common/contracts';
import type { SessionState } from '../../common/types/session.types';

/**
 * Registry of live nights, keyed by `session_id`.
 *
 * Nights run in parallel (PS §6) and are fully isolated. This registry is the
 * single place that keeps them apart. No database, no Redis, no arbitrary
 * eviction during evaluation.
 */
@Injectable()
export class StorageService implements StorageServiceContract {
  private readonly sessions = new Map<string, SessionState>();

  /** Mutable session state for `sessionId`, or `undefined` if not registered. */
  get(sessionId: string): SessionState | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Register a newly initialized night.
   *
   * Throws if `sessionId` is empty, mismatched with `initial.session_id`, or
   * already registered (without modifying the existing session).
   */
  create(sessionId: string, initial: SessionState): SessionState {
    if (!sessionId) {
      throw new Error('Session id must be non-empty');
    }

    if (initial.session_id !== sessionId) {
      throw new Error(
        `Session id mismatch: key "${sessionId}" does not match state "${initial.session_id}"`,
      );
    }

    if (this.sessions.has(sessionId)) {
      throw new Error(`Session already exists: ${sessionId}`);
    }

    this.sessions.set(sessionId, initial);
    return initial;
  }

  /** True when `sessionId` is registered in the store. */
  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  /** Explicitly remove a night (testing/manual cleanup only; never auto-evicts). */
  remove(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  /** Number of registered nights currently held in memory. */
  get size(): number {
    return this.sessions.size;
  }

  /** Read-only list of registered `session_id` keys. */
  keys(): readonly string[] {
    return Object.freeze(Array.from(this.sessions.keys()));
  }
}
