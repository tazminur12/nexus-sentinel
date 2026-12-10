import { Injectable } from '@nestjs/common';

import type { ValidationServiceContract } from '../../common/contracts';
import type { Event } from '../../common/types/event.types';
import type { ErrorCode } from '../../common/types/response.types';
import type { SessionSnapshot } from '../../common/types/session.types';

/**
 * Request validation (Problem Statement §7, §8.4).
 *
 * An invalid event (400) changes no state, is not stored, and does not take
 * its seq's turn. Phase 02 freezes the method signatures; bodies land later.
 */
@Injectable()
export class ValidationService implements ValidationServiceContract {
  validateStructure(_raw: unknown): Event {
    throw new Error('Event validation is not implemented yet (Phase 09).');
  }

  validateContext(_event: Event, _session: SessionSnapshot | null): void {
    throw new Error('Event context validation is not implemented yet (Phase 09).');
  }

  get errorCodes(): readonly ErrorCode[] {
    return [
      'MALFORMED_JSON',
      'MISSING_FIELD',
      'INVALID_FIELD',
      'UNKNOWN_TYPE',
      'UNKNOWN_SESSION',
      'UNKNOWN_ACCOUNT',
    ];
  }
}
