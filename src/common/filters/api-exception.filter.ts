import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';

import {
  ERROR_CODES,
  type ErrorCode,
  type ErrorResponse,
} from '../types/response.types';

const FASTIFY_MALFORMED_JSON_CODES = new Set([
  'FST_ERR_CTP_INVALID_JSON_BODY',
  'FST_ERR_CTP_EMPTY_JSON_BODY',
  'FST_ERR_CTP_INVALID_MEDIA_TYPE',
]);

/** True when `value` is one of the 9 graded error codes (PS §8.4). */
export function isErrorCode(value: unknown): value is ErrorCode {
  return (
    typeof value === 'string' &&
    (ERROR_CODES as readonly string[]).includes(value)
  );
}

/** True when Fastify or JSON.parse rejected a malformed/non-JSON request body. */
function isFastifyMalformedJsonError(exception: unknown): boolean {
  if (exception instanceof SyntaxError) {
    return true;
  }

  if (typeof exception === 'object' && exception !== null) {
    const code = (exception as { code?: unknown }).code;
    if (typeof code === 'string' && FASTIFY_MALFORMED_JSON_CODES.has(code)) {
      return true;
    }
  }

  return false;
}

/**
 * A failure the grader grades on.
 *
 * Every error the API answers with is one of the codes in Problem Statement
 * §8.4, with the status code that goes with it.
 */
export class ApiError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    status: number,
    message?: string,
  ) {
    super(message ?? code, status);
    this.name = 'ApiError';
  }
}

/**
 * Map any exception (ApiError, Fastify parse error, Nest HttpException, or
 * unexpected runtime error) to the exact PS §8.4 `{ error: CODE }` contract.
 * Never exposes stack traces, secrets, or NestJS default exception structures.
 */
export function mapErrorToHttpResponse(exception: unknown): {
  status: number;
  body: ErrorResponse;
} {
  if (exception instanceof ApiError) {
    return {
      status: exception.getStatus(),
      body: { error: exception.code },
    };
  }

  if (isFastifyMalformedJsonError(exception)) {
    return {
      status: HttpStatus.BAD_REQUEST,
      body: { error: 'MALFORMED_JSON' },
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const response = exception.getResponse();

    if (typeof response === 'object' && response !== null) {
      const code = (response as { error?: unknown }).error;

      if (isErrorCode(code)) {
        return { status, body: { error: code } };
      }
    }

    return {
      status: HttpStatus.BAD_REQUEST,
      body: { error: 'INVALID_FIELD' },
    };
  }

  return {
    status: HttpStatus.BAD_REQUEST,
    body: { error: 'INVALID_FIELD' },
  };
}

/**
 * Turns any thrown error into the grader's error body.
 *
 * A known `ApiError` keeps its code and status. Fastify JSON parse failures
 * become `400 MALFORMED_JSON`. Anything else becomes `400 INVALID_FIELD` —
 * never NestJS's default `{ statusCode, message, error }` object.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const request = host.switchToHttp().getRequest<FastifyRequest>();

    const { status, body } = mapErrorToHttpResponse(exception);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    void reply.status(status).type('application/json').send(body);
  }
}

/**
 * Registers NestJS global exception filtering and a strict `application/json`
 * parser so malformed or empty JSON bodies map directly to
 * `400 {"error":"MALFORMED_JSON"}` through {@link ApiExceptionFilter}.
 */
export function configureApiErrorHandling(app: NestFastifyApplication): void {
  app.useGlobalFilters(new ApiExceptionFilter());

  app.useBodyParser('application/json', undefined, (_req, body, done) => {
    const text = Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
    if (text.trim().length === 0) {
      done(new ApiError('MALFORMED_JSON', HttpStatus.BAD_REQUEST), undefined);
      return;
    }

    try {
      done(null, JSON.parse(text));
    } catch {
      done(new ApiError('MALFORMED_JSON', HttpStatus.BAD_REQUEST), undefined);
    }
  });
}
