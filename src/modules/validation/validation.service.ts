import { Injectable } from '@nestjs/common';
import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';

import {
  EVENT_TYPES,
  isEventType,
  type EventType,
} from '../../common/constants/event-types';
import { HTTP_BAD_REQUEST } from '../../common/constants/protocol';
import type { ValidationServiceContract } from '../../common/contracts';
import { ApiError } from '../../common/filters/api-exception.filter';
import { isMoneyEvent, type Event } from '../../common/types/event.types';
import type { ErrorCode } from '../../common/types/response.types';
import type { SessionSnapshot } from '../../common/types/session.types';
import { isValidTimestamp } from '../../common/utils/time';
import { EVENT_SCHEMAS } from './event.schemas';

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_TIMESTAMP_PARTS =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|([+-])(\d{2}):(\d{2}))$/;

/**
 * Request validation (Problem Statement §7, §8.4).
 *
 * Uses Ajv with strict typing (no coercion, no default injection, no field
 * removal) paired with semantic validators for calendar dates, timestamps and
 * safe-integer ranges. Never mutates session state and never consumes `seq`.
 */
@Injectable()
export class ValidationService implements ValidationServiceContract {
  private readonly validators: ReadonlyMap<EventType, ValidateFunction>;

  constructor() {
    const ajv = new Ajv({
      allErrors: true,
      strict: true,
      coerceTypes: false,
      useDefaults: false,
      removeAdditional: false,
    });

    const compiled = new Map<EventType, ValidateFunction>();
    for (const type of EVENT_TYPES) {
      compiled.set(type, ajv.compile(EVENT_SCHEMAS[type]));
    }
    this.validators = compiled;
  }

  validateStructure(raw: unknown): Event {
    if (!isPlainObject(raw)) {
      throw new ApiError(
        'MALFORMED_JSON',
        HTTP_BAD_REQUEST,
        'Request body must be a JSON object',
      );
    }

    const rawType = raw['type'];
    if (rawType === undefined || rawType === null) {
      throw new ApiError(
        'MISSING_FIELD',
        HTTP_BAD_REQUEST,
        'Missing required field: type',
      );
    }

    if (typeof rawType !== 'string') {
      throw new ApiError(
        'INVALID_FIELD',
        HTTP_BAD_REQUEST,
        'Field type must be a string',
      );
    }

    if (!isEventType(rawType)) {
      throw new ApiError(
        'UNKNOWN_TYPE',
        HTTP_BAD_REQUEST,
        `Unknown event type: ${rawType}`,
      );
    }

    const validate = this.validators.get(rawType)!;
    if (!validate(raw)) {
      throw mapAjvErrors(raw, validate.errors ?? []);
    }

    const event = raw as unknown as Event;
    validateSemantics(event);
    return event;
  }

  validateContext(event: Event, session: SessionSnapshot | null): void {
    if (session === null) {
      if (event.type !== 'SESSION_START') {
        throw new ApiError(
          'UNKNOWN_SESSION',
          HTTP_BAD_REQUEST,
          `Unknown session: ${event.session_id}`,
        );
      }

      if (event.seq !== 1) {
        throw new ApiError(
          'INVALID_FIELD',
          HTTP_BAD_REQUEST,
          'SESSION_START must have seq 1',
        );
      }

      return;
    }

    if (event.type === 'SESSION_START') {
      if (event.seq !== 1) {
        throw new ApiError(
          'INVALID_FIELD',
          HTTP_BAD_REQUEST,
          'SESSION_START must have seq 1',
        );
      }
      return;
    }

    if (isMoneyEvent(event)) {
      if (!session.accounts.has(event.account_id)) {
        throw new ApiError(
          'UNKNOWN_ACCOUNT',
          HTTP_BAD_REQUEST,
          `Unknown account: ${event.account_id}`,
        );
      }

      if (event.type === 'TRANSFER' && event.rail === 'INTERNAL') {
        if (!session.accounts.has(event.counterparty.account_id)) {
          throw new ApiError(
            'UNKNOWN_ACCOUNT',
            HTTP_BAD_REQUEST,
            `Unknown INTERNAL receiver account: ${event.counterparty.account_id}`,
          );
        }
      }
    }
  }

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Resolve a JSON Pointer (Ajv `instancePath`) against `root` to detect
 * whether a failed required field was supplied as `null` (PS §8.4: a required
 * field present with value `null` is `MISSING_FIELD`, not `INVALID_FIELD`).
 */
function valueAtPointer(root: unknown, pointer: string): unknown {
  if (!pointer) {
    return root;
  }

  const segments = pointer
    .slice(1)
    .split('/')
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'));

  let current: unknown = root;
  for (const segment of segments) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function mapAjvErrors(
  raw: Record<string, unknown>,
  errors: readonly ErrorObject[],
): ApiError {
  for (const error of errors) {
    if (error.keyword === 'required') {
      return new ApiError(
        'MISSING_FIELD',
        HTTP_BAD_REQUEST,
        error.message ?? 'Missing required field',
      );
    }

    if (
      error.keyword === 'type' &&
      valueAtPointer(raw, error.instancePath) === null
    ) {
      return new ApiError(
        'MISSING_FIELD',
        HTTP_BAD_REQUEST,
        `Required field at ${error.instancePath} cannot be null`,
      );
    }
  }

  const first = errors[0];
  return new ApiError(
    'INVALID_FIELD',
    HTTP_BAD_REQUEST,
    first?.message ?? 'Invalid field value',
  );
}

function validateSemantics(event: Event): void {
  assertSafeInt(event.seq, 'seq');
  assertTimestamp(event.ts, 'ts');
  assertTimestamp(event.received_at, 'received_at');

  if (event.type === 'SESSION_START') {
    assertTimestamp(event.config.night_start, 'config.night_start');
    assertTimestamp(event.config.night_end, 'config.night_end');
    assertSafeInt(
      event.config.hold_capacity_per_hour,
      'config.hold_capacity_per_hour',
    );
    assertSafeInt(event.config.gap_timeout_ms, 'config.gap_timeout_ms');

    for (const account of event.config.accounts) {
      assertSafeInt(account.balance, 'config.accounts[].balance');
    }

    for (const rule of event.config.rules.rules) {
      assertSafeInt(rule.priority, 'config.rules.rules[].priority');
    }
  }

  if (event.type === 'RULES_UPDATE') {
    for (const rule of event.rules.rules) {
      assertSafeInt(rule.priority, 'rules.rules[].priority');
    }
  }

  if (event.type === 'ANALYST_VERDICT') {
    assertSafeInt(event.ref_seq, 'ref_seq');
  }

  if ('customer' in event && event.customer) {
    assertSafeInt(event.customer.account_age_days, 'customer.account_age_days');
    assertSafeInt(event.customer.last_active_days, 'customer.last_active_days');
    assertSafeInt(event.customer.avg_monthly_out, 'customer.avg_monthly_out');
  }

  if (isMoneyEvent(event)) {
    assertSafeInt(event.amount, 'amount');
  }

  if (
    event.type === 'TRANSFER' &&
    event.counterparty.first_seen !== null &&
    !isValidCalendarDate(event.counterparty.first_seen)
  ) {
    throw new ApiError(
      'INVALID_FIELD',
      HTTP_BAD_REQUEST,
      'Invalid counterparty.first_seen date',
    );
  }
}

function assertSafeInt(value: number, field: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new ApiError(
      'INVALID_FIELD',
      HTTP_BAD_REQUEST,
      `${field} must be a safe integer`,
    );
  }
}

function assertTimestamp(value: string, field: string): void {
  if (!isValidStrictTimestamp(value)) {
    throw new ApiError(
      'INVALID_FIELD',
      HTTP_BAD_REQUEST,
      `Invalid timestamp for ${field}`,
    );
  }
}

/** Rejects impossible calendar dates (e.g. Feb 30) that V8 Date.parse rolls over. */
function isRealCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidCalendarDate(value: string): boolean {
  const match = CALENDAR_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  return isRealCalendarDate(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  );
}

function isValidStrictTimestamp(value: string): boolean {
  if (!isValidTimestamp(value)) {
    return false;
  }

  const match = ISO_TIMESTAMP_PARTS.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (!isRealCalendarDate(year, month, day)) {
    return false;
  }

  if (hour > 23 || minute > 59 || second > 59) {
    return false;
  }

  if (match[7] !== 'Z') {
    const offsetHour = Number(match[9]);
    const offsetMinute = Number(match[10]);
    if (offsetHour > 23 || offsetMinute > 59) {
      return false;
    }
  }

  return true;
}
