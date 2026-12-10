import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { ERROR_CODES } from '../types/response.types';
import {
  ApiError,
  isErrorCode,
  mapErrorToHttpResponse,
} from './api-exception.filter';

describe('ApiExceptionFilter error mapping', () => {
  it('maps every official ApiError code with exact status and body', () => {
    const cases: Array<[number, (typeof ERROR_CODES)[number]]> = [
      [400, 'MALFORMED_JSON'],
      [400, 'MISSING_FIELD'],
      [400, 'INVALID_FIELD'],
      [400, 'UNKNOWN_TYPE'],
      [400, 'UNKNOWN_SESSION'],
      [400, 'UNKNOWN_ACCOUNT'],
      [409, 'PAYLOAD_MISMATCH'],
      [409, 'STALE_SEQ'],
      [422, 'COMPILATION_FAILED'],
    ];

    for (const [status, code] of cases) {
      expect(isErrorCode(code)).toBe(true);
      const mapped = mapErrorToHttpResponse(new ApiError(code, status, 'secret'));
      expect(mapped).toEqual({ status, body: { error: code } });
      expect(Object.keys(mapped.body)).toEqual(['error']);
    }
  });

  it('maps Fastify malformed JSON errors and SyntaxError to 400 MALFORMED_JSON', () => {
    for (const code of [
      'FST_ERR_CTP_INVALID_JSON_BODY',
      'FST_ERR_CTP_EMPTY_JSON_BODY',
      'FST_ERR_CTP_INVALID_MEDIA_TYPE',
    ]) {
      expect(mapErrorToHttpResponse({ code, statusCode: 400 })).toEqual({
        status: 400,
        body: { error: 'MALFORMED_JSON' },
      });
    }

    expect(
      mapErrorToHttpResponse(new SyntaxError('Unexpected token } in JSON')),
    ).toEqual({
      status: 400,
      body: { error: 'MALFORMED_JSON' },
    });
  });

  it('never leaks NestJS default exception structures or stack traces', () => {
    expect(
      mapErrorToHttpResponse(new BadRequestException('internal detail')),
    ).toEqual({
      status: 400,
      body: { error: 'INVALID_FIELD' },
    });

    expect(mapErrorToHttpResponse(new NotFoundException())).toEqual({
      status: 400,
      body: { error: 'INVALID_FIELD' },
    });

    expect(
      mapErrorToHttpResponse(
        new UnprocessableEntityException({ error: 'COMPILATION_FAILED' }),
      ),
    ).toEqual({
      status: 422,
      body: { error: 'COMPILATION_FAILED' },
    });

    const unexpected = mapErrorToHttpResponse(new Error('OPENAI_API_KEY=sk-123'));
    expect(unexpected).toEqual({ status: 400, body: { error: 'INVALID_FIELD' } });
    expect(JSON.stringify(unexpected)).not.toContain('sk-123');
  });
});
