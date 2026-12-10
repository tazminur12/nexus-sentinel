import type { AnySchemaObject } from 'ajv';

import {
  AGE_BANDS,
  CUSTOMER_SEGMENTS,
  ENTRY_MODES,
  MONEY_DECISIONS,
  RAILS,
  RULE_REASONS,
  VERDICTS,
} from '../../common/constants/enums';
import type { EventType } from '../../common/constants/event-types';

/**
 * Centralized JSON Schema registry for all 15 official Night Watch event types
 * (Problem Statement §7, Rule Language §1.1).
 *
 * Every object schema sets `additionalProperties: true` so unlisted fields are
 * ignored without silent removal (PS §7.2). Ajv is configured with
 * `coerceTypes: false`, `useDefaults: false`, and `removeAdditional: false`.
 */

const NON_EMPTY_STRING: AnySchemaObject = { type: 'string', minLength: 1 };
const ANY_STRING: AnySchemaObject = { type: 'string' };
const POSITIVE_INT: AnySchemaObject = { type: 'integer', minimum: 1 };
const NON_NEGATIVE_INT: AnySchemaObject = { type: 'integer', minimum: 0 };
const OPTIONAL_NULLABLE_STRING: AnySchemaObject = {
  type: ['string', 'null'],
};

const CUSTOMER_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: [
    'id',
    'segment',
    'age_band',
    'account_age_days',
    'last_active_days',
    'avg_monthly_out',
    'home_geo',
  ],
  properties: {
    id: NON_EMPTY_STRING,
    segment: { type: 'string', enum: [...CUSTOMER_SEGMENTS] },
    age_band: { type: 'string', enum: [...AGE_BANDS] },
    account_age_days: NON_NEGATIVE_INT,
    last_active_days: NON_NEGATIVE_INT,
    avg_monthly_out: NON_NEGATIVE_INT,
    home_geo: NON_EMPTY_STRING,
  },
};

const COUNTERPARTY_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: ['account_id', 'bank', 'name', 'first_seen'],
  properties: {
    account_id: NON_EMPTY_STRING,
    bank: NON_EMPTY_STRING,
    name: ANY_STRING,
    /** Key is required; value may be `YYYY-MM-DD` or `null` (PS §7.6). */
    first_seen: { type: ['string', 'null'] },
  },
};

const BENEFICIARY_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: ['account_id', 'bank', 'name'],
  properties: {
    account_id: NON_EMPTY_STRING,
    bank: NON_EMPTY_STRING,
    name: ANY_STRING,
  },
};

const MERCHANT_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: ['id', 'category', 'country'],
  properties: {
    id: NON_EMPTY_STRING,
    category: NON_EMPTY_STRING,
    country: NON_EMPTY_STRING,
  },
};

const ACCOUNT_CONFIG_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: ['account_id', 'customer_id', 'balance'],
  properties: {
    account_id: NON_EMPTY_STRING,
    customer_id: NON_EMPTY_STRING,
    balance: NON_NEGATIVE_INT,
  },
};

const RAW_RULE_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: ['id', 'priority', 'enabled', 'text'],
  properties: {
    id: NON_EMPTY_STRING,
    priority: { type: 'integer' },
    enabled: { type: 'boolean' },
    text: ANY_STRING,
  },
};

const RAW_RULESET_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: ['version', 'default', 'rules'],
  properties: {
    version: NON_EMPTY_STRING,
    default: {
      type: 'object',
      additionalProperties: true,
      required: ['decision', 'reason'],
      properties: {
        decision: { type: 'string', enum: [...MONEY_DECISIONS] },
        reason: { type: 'string', enum: [...RULE_REASONS] },
      },
    },
    rules: {
      type: 'array',
      items: RAW_RULE_SCHEMA,
    },
  },
};

const SESSION_CONFIG_SCHEMA: AnySchemaObject = {
  type: 'object',
  additionalProperties: true,
  required: [
    'night_start',
    'night_end',
    'hold_capacity_per_hour',
    'gap_timeout_ms',
    'accounts',
    'rules',
  ],
  properties: {
    night_start: NON_EMPTY_STRING,
    night_end: NON_EMPTY_STRING,
    hold_capacity_per_hour: NON_NEGATIVE_INT,
    gap_timeout_ms: NON_NEGATIVE_INT,
    accounts: {
      type: 'array',
      items: ACCOUNT_CONFIG_SCHEMA,
    },
    rules: RAW_RULESET_SCHEMA,
  },
};

function buildEventSchema(
  type: EventType,
  required: string[],
  properties: Record<string, AnySchemaObject>,
): AnySchemaObject {
  return {
    type: 'object',
    additionalProperties: true,
    required: ['session_id', 'seq', 'type', 'ts', 'received_at', ...required],
    properties: {
      session_id: NON_EMPTY_STRING,
      seq: POSITIVE_INT,
      type: { const: type },
      ts: NON_EMPTY_STRING,
      received_at: NON_EMPTY_STRING,
      ...properties,
    },
  };
}

/** Schema registry keyed by every official `EventType` (PS §7.3). */
export const EVENT_SCHEMAS: Readonly<Record<EventType, AnySchemaObject>> = {
  SESSION_START: buildEventSchema('SESSION_START', ['config'], {
    config: SESSION_CONFIG_SCHEMA,
  }),

  SESSION_END: buildEventSchema('SESSION_END', [], {}),

  RULES_UPDATE: buildEventSchema('RULES_UPDATE', ['rules'], {
    rules: RAW_RULESET_SCHEMA,
  }),

  ANALYST_VERDICT: buildEventSchema('ANALYST_VERDICT', ['ref_seq', 'verdict'], {
    ref_seq: POSITIVE_INT,
    verdict: { type: 'string', enum: [...VERDICTS] },
  }),

  BENEFICIARY_ADD: buildEventSchema(
    'BENEFICIARY_ADD',
    ['customer', 'beneficiary'],
    {
      customer: CUSTOMER_SCHEMA,
      beneficiary: BENEFICIARY_SCHEMA,
    },
  ),

  BILL_PAY: buildEventSchema(
    'BILL_PAY',
    ['customer', 'account_id', 'amount', 'biller_category'],
    {
      customer: CUSTOMER_SCHEMA,
      account_id: NON_EMPTY_STRING,
      amount: POSITIVE_INT,
      biller_category: NON_EMPTY_STRING,
    },
  ),

  CARD_TXN: buildEventSchema(
    'CARD_TXN',
    ['customer', 'account_id', 'amount', 'card_id', 'merchant', 'entry_mode'],
    {
      customer: CUSTOMER_SCHEMA,
      account_id: NON_EMPTY_STRING,
      amount: POSITIVE_INT,
      card_id: NON_EMPTY_STRING,
      merchant: MERCHANT_SCHEMA,
      entry_mode: { type: 'string', enum: [...ENTRY_MODES] },
    },
  ),

  DEVICE_CHANGE: buildEventSchema(
    'DEVICE_CHANGE',
    ['customer', 'old_device_id', 'new_device_id'],
    {
      customer: CUSTOMER_SCHEMA,
      old_device_id: NON_EMPTY_STRING,
      new_device_id: NON_EMPTY_STRING,
    },
  ),

  LOGIN: buildEventSchema('LOGIN', ['customer', 'device_id', 'geo', 'success'], {
    customer: CUSTOMER_SCHEMA,
    device_id: NON_EMPTY_STRING,
    geo: NON_EMPTY_STRING,
    success: { type: 'boolean' },
  }),

  MFS_CASHOUT: buildEventSchema(
    'MFS_CASHOUT',
    ['customer', 'account_id', 'amount', 'agent_id', 'geo'],
    {
      customer: CUSTOMER_SCHEMA,
      account_id: NON_EMPTY_STRING,
      amount: POSITIVE_INT,
      agent_id: NON_EMPTY_STRING,
      geo: NON_EMPTY_STRING,
      memo: OPTIONAL_NULLABLE_STRING,
    },
  ),

  PASSWORD_RESET: buildEventSchema(
    'PASSWORD_RESET',
    ['customer', 'device_id', 'method'],
    {
      customer: CUSTOMER_SCHEMA,
      device_id: NON_EMPTY_STRING,
      method: NON_EMPTY_STRING,
    },
  ),

  REMITTANCE_IN: buildEventSchema(
    'REMITTANCE_IN',
    ['customer', 'account_id', 'amount', 'source_country'],
    {
      customer: CUSTOMER_SCHEMA,
      account_id: NON_EMPTY_STRING,
      amount: POSITIVE_INT,
      source_country: NON_EMPTY_STRING,
    },
  ),

  SALARY_CREDIT: buildEventSchema(
    'SALARY_CREDIT',
    ['customer', 'account_id', 'amount', 'source'],
    {
      customer: CUSTOMER_SCHEMA,
      account_id: NON_EMPTY_STRING,
      amount: POSITIVE_INT,
      source: NON_EMPTY_STRING,
    },
  ),

  SIM_SWAP: buildEventSchema('SIM_SWAP', ['customer'], {
    customer: CUSTOMER_SCHEMA,
  }),

  TRANSFER: buildEventSchema(
    'TRANSFER',
    [
      'customer',
      'account_id',
      'amount',
      'rail',
      'device_id',
      'geo',
      'counterparty',
    ],
    {
      customer: CUSTOMER_SCHEMA,
      account_id: NON_EMPTY_STRING,
      amount: POSITIVE_INT,
      rail: { type: 'string', enum: [...RAILS] },
      device_id: NON_EMPTY_STRING,
      geo: NON_EMPTY_STRING,
      counterparty: COUNTERPARTY_SCHEMA,
      memo: OPTIONAL_NULLABLE_STRING,
    },
  ),
};
