import { Injectable } from '@nestjs/common';

import type { RawEvent } from '../../common/types/event.types';

/**
 * The sequencer.
 *
 * Events of a night do not arrive in order: they arrive late, twice, or not
 * at all (Problem Statement §3). The sequencer puts each night back in
 * order, waits `config.gap_timeout_ms` for a missing event and then gives
 * its seq up, and detects the three seq-level errors:
 *
 * - `409 PAYLOAD_MISMATCH` — a known seq arrives with a different payload;
 * - `409 STALE_SEQ` — an event arrives after the night moved past its seq;
 * - a duplicate — answered with the response given the first time.
 *
 * The gap timeout comes from the session config; it is never hardcoded.
 *
 * Phase 01 prepares the seam only — no event is sequenced yet.
 */
@Injectable()
export class SequencerService {
  /**
   * Places an event in the order of its night.
   *
   * Throws until the sequencer lands in Phase 02.
   */
  sequence(_event: RawEvent): never {
    throw new Error('Event sequencing is not implemented yet (Phase 02).');
  }
}
