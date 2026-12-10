import { Injectable } from '@nestjs/common';

import type {
  LedgerApplyInput,
  LedgerPrecheckResult,
  LedgerServiceContract,
} from '../../common/contracts';
import type { Event } from '../../common/types/event.types';
import type { DecideResponse } from '../../common/types/response.types';
import type { SessionSnapshot, SessionState } from '../../common/types/session.types';

/**
 * Ledger — sole owner of financial mutation (Problem Statement §10).
 */
@Injectable()
export class LedgerService implements LedgerServiceContract {
  precheck(_event: Event, _state: SessionSnapshot): LedgerPrecheckResult {
    throw new Error('Ledger precheck is not implemented yet (Phase 07).');
  }

  apply(
    _event: Event,
    _outcome: LedgerApplyInput,
    _state: SessionState,
  ): DecideResponse {
    throw new Error('Ledger apply is not implemented yet (Phase 07).');
  }

  verdict(_event: Event, _state: SessionState): DecideResponse {
    throw new Error('Ledger verdict is not implemented yet (Phase 07).');
  }
}
