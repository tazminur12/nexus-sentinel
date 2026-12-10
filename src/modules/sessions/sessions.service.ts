import { Injectable } from '@nestjs/common';

import type { SessionsServiceContract } from '../../common/contracts';
import type { SessionConfig } from '../../common/types/event.types';
import type { SessionSnapshot, SessionState } from '../../common/types/session.types';

/**
 * Session lifecycle (Problem Statement §5–§6).
 *
 * One session is one simulated night. `SESSION_START` creates it;
 * `SESSION_END` closes it. Nights are fully isolated.
 */
@Injectable()
export class SessionsService implements SessionsServiceContract {
  create(_sessionId: string, _config: SessionConfig): SessionState {
    throw new Error('Session create is not implemented yet (Phase 03).');
  }

  get(_sessionId: string): SessionState | undefined {
    throw new Error('Session get is not implemented yet (Phase 03).');
  }

  snapshot(_sessionId: string): SessionSnapshot | undefined {
    throw new Error('Session snapshot is not implemented yet (Phase 03).');
  }

  end(_sessionId: string): void {
    throw new Error('Session end is not implemented yet (Phase 03).');
  }

  has(_sessionId: string): boolean {
    throw new Error('Session has is not implemented yet (Phase 03).');
  }
}
