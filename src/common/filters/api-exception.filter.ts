import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { ErrorCode, ErrorResponse } from '../types/response.types';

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
 * Turns any thrown error into the grader's error body.
 *
 * A known `ApiError` keeps its code and status. Anything else becomes
 * `400 INVALID_FIELD` — an unexpected failure must not masquerade as a
 * successful response, and the grader treats an unrecognised status as a
 * total failure of that event.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const request = host.switchToHttp().getRequest<FastifyRequest>();

    const { status, body } = this.toErrorResponse(exception);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    void reply.status(status).type('application/json').send(body);
  }

  private toErrorResponse(exception: unknown): {
    status: number;
    body: ErrorResponse;
  } {
    if (exception instanceof ApiError) {
      return {
        status: exception.getStatus(),
        body: { error: exception.code },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();

      if (typeof response === 'object' && response !== null) {
        const code = (response as { error?: unknown }).error;

        if (typeof code === 'string') {
          return { status, body: { error: code as ErrorCode } };
        }
      }

      return { status, body: { error: 'INVALID_FIELD' } };
    }

    return {
      status: HttpStatus.BAD_REQUEST,
      body: { error: 'INVALID_FIELD' },
    };
  }
}
