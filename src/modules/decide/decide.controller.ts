import { Body, Controller, HttpCode, Post } from '@nestjs/common';

import { ApiError } from '../../common/filters/api-exception.filter';
import type {
  DecideResponse,
  ErrorResponse,
} from '../../common/types/response.types';
import { DecideService } from './decide.service';

/**
 * The `/decide` endpoint (Problem Statement §5).
 *
 * Success → HTTP 200 with the DecideResponse body.
 * Graded errors → thrown as {@link ApiError} so the filter emits
 * `{ "error": "CODE" }` with the correct status (400 / 409 / 422).
 */
@Controller('decide')
export class DecideController {
  constructor(private readonly decideService: DecideService) {}

  @Post()
  @HttpCode(200)
  async decide(
    @Body() body: unknown,
  ): Promise<DecideResponse | ErrorResponse> {
    const result = await this.decideService.decide(body);

    if (result.status !== 200) {
      const code =
        typeof result.body === 'object' &&
        result.body !== null &&
        'error' in result.body
          ? result.body.error
          : 'INVALID_FIELD';
      throw new ApiError(code, result.status);
    }

    return result.body;
  }
}
