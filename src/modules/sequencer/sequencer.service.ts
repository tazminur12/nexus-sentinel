import { Injectable } from '@nestjs/common';

import type {
  SequencerProcessFn,
  SequencerServiceContract,
} from '../../common/contracts';
import type { Event } from '../../common/types/event.types';
import type { HttpResult } from '../../common/types/response.types';

/**
 * Sequencer — session-wide ordering, gaps, duplicates, response cache (PS §6).
 *
 * Never holds a session mutation lock while waiting for a missing predecessor.
 */
@Injectable()
export class SequencerService implements SequencerServiceContract {
  async submit(
    _event: Event,
    _process: SequencerProcessFn,
  ): Promise<HttpResult> {
    throw new Error('Event sequencing is not implemented yet (Phase 08).');
  }
}
