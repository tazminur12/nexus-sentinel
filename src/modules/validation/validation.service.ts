import { Injectable } from '@nestjs/common';

import type { ErrorCode } from '../../common/types/event.types';

/**
 * Request validation.
 *
 * An event that cannot be accepted is answered with HTTP 400 or 409 and
 * `{"error":"<CODE>"}` (Problem Statement §8.4):
 *
 * | Code | Cause |
 * | --- | --- |
 * | `MALFORMED_JSON` | the body is not valid JSON, or not a JSON object |
 * | `MISSING_FIELD` | a required field is absent or null |
 * | `INVALID_FIELD` | a field has the wrong type or an impossible value |
 * | `UNKNOWN_TYPE` | `type` is not one of the event types |
 * | `UNKNOWN_SESSION` | the session has had no `SESSION_START` |
 * | `UNKNOWN_ACCOUNT` | the account is not in `config.accounts` |
 *
 * An invalid event changes no state, is not stored, and does not take its
 * seq's turn.
 *
 * Phase 01 prepares the seam only — no event is validated yet.
 */
@Injectable()
export class ValidationService {
  /**
   * Validates an event.
   *
   * Throws until the validation layer lands in Phase 02.
   */
  validate(_event: unknown): never {
    throw new Error('Event validation is not implemented yet (Phase 02).');
  }

  /** The error codes this module can raise. */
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
