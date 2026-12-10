import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';

import { MONEY_DECISIONS, RULE_REASONS } from '../../../common/constants/enums';
import { RULE_OPERATORS } from '../../../common/types/rule.types';

/** Max nesting depth for conditions (RL §1.1). */
export const MAX_CONDITION_DEPTH = 5;

const conditionSchema = {
  $id: 'night-watch-condition',
  oneOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: ['fact', 'op'],
      properties: {
        fact: { type: 'string', minLength: 1 },
        op: { type: 'string', enum: [...RULE_OPERATORS] },
        value: {},
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['all'],
      properties: {
        all: {
          type: 'array',
          items: { $ref: 'night-watch-condition' },
        },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['any'],
      properties: {
        any: {
          type: 'array',
          items: { $ref: 'night-watch-condition' },
        },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['not'],
      properties: {
        not: { $ref: 'night-watch-condition' },
      },
    },
  ],
} as const;

const compiledRuleBodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['when', 'then', 'stop'],
  properties: {
    when: { $ref: 'night-watch-condition' },
    then: {
      type: 'object',
      additionalProperties: false,
      required: ['decision', 'reason', 'freeze'],
      properties: {
        decision: { type: 'string', enum: [...MONEY_DECISIONS] },
        reason: { type: 'string', enum: [...RULE_REASONS] },
        freeze: { type: 'boolean' },
      },
    },
    stop: { type: 'boolean' },
  },
} as const;

let validateFn: ValidateFunction | null = null;

function getValidator(): ValidateFunction {
  if (validateFn) {
    return validateFn;
  }

  const ajv = new Ajv({
    allErrors: true,
    strict: false,
    validateSchema: false,
  });
  ajv.addSchema(conditionSchema);
  validateFn = ajv.compile(compiledRuleBodySchema);
  return validateFn;
}

export interface AstValidationResult {
  ok: boolean;
  errors: string[];
}

/** Structural AST check for a compiled rule body (when/then/stop). */
export function validateCompiledRuleAst(body: unknown): AstValidationResult {
  const validate = getValidator();
  const ok = validate(body);

  if (ok) {
    return { ok: true, errors: [] };
  }

  const errors = (validate.errors ?? []).map(formatAjvError);
  return { ok: false, errors };
}

function formatAjvError(error: ErrorObject): string {
  const path = error.instancePath || '/';
  return `${path} ${error.message ?? 'invalid'}`.trim();
}

/** JSON Schema used for OpenAI structured outputs (non-recursive via $defs). */
export function buildOpenAiRuleJsonSchema(): Record<string, unknown> {
  const conditionDef: Record<string, unknown> = {
    anyOf: [
      {
        type: 'object',
        additionalProperties: false,
        required: ['fact', 'op', 'value'],
        properties: {
          fact: { type: 'string' },
          op: { type: 'string', enum: [...RULE_OPERATORS] },
          value: {
            anyOf: [
              { type: 'string' },
              { type: 'number' },
              { type: 'boolean' },
              { type: 'null' },
              {
                type: 'array',
                items: {
                  anyOf: [
                    { type: 'string' },
                    { type: 'number' },
                    { type: 'boolean' },
                    { type: 'null' },
                  ],
                },
              },
            ],
          },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['all'],
        properties: {
          all: {
            type: 'array',
            items: { $ref: '#/$defs/condition' },
          },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['any'],
        properties: {
          any: {
            type: 'array',
            items: { $ref: '#/$defs/condition' },
          },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['not'],
        properties: {
          not: { $ref: '#/$defs/condition' },
        },
      },
    ],
  };

  return {
    type: 'object',
    additionalProperties: false,
    required: ['when', 'then', 'stop'],
    properties: {
      when: { $ref: '#/$defs/condition' },
      then: {
        type: 'object',
        additionalProperties: false,
        required: ['decision', 'reason', 'freeze'],
        properties: {
          decision: { type: 'string', enum: [...MONEY_DECISIONS] },
          reason: { type: 'string', enum: [...RULE_REASONS] },
          freeze: { type: 'boolean' },
        },
      },
      stop: { type: 'boolean' },
    },
    $defs: {
      condition: conditionDef,
    },
  };
}
