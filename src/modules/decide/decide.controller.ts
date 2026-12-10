import { Controller, Post } from '@nestjs/common';

/**
 * The `/decide` endpoint.
 *
 * Problem Statement §5: every event type uses this route; the event's `type`
 * says which one it is. The handler answers synchronously within the
 * grader's 8-second budget (§6.2).
 *
 * Phase 01 prepares the route only — the pipeline lands in Phase 02.
 */
@Controller('decide')
export class DecideController {
  @Post()
  decide(): never {
    throw new Error('POST /decide is not implemented yet (Phase 02).');
  }
}
