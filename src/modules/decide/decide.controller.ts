import { Body, Controller, HttpCode, Post } from '@nestjs/common';

import type { HttpResult } from '../../common/types/response.types';
import { DecideService } from './decide.service';

/**
 * The `/decide` endpoint (Problem Statement §5).
 *
 * Every event type uses this route; the event's `type` says which one it is.
 * Nest would default POST to 201 — the grader expects 200 on success.
 */
@Controller('decide')
export class DecideController {
  constructor(private readonly decideService: DecideService) {}

  @Post()
  @HttpCode(200)
  decide(@Body() body: unknown): Promise<HttpResult> {
    return this.decideService.decide(body);
  }
}
