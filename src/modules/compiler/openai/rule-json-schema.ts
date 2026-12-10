import { MONEY_DECISIONS, RULE_REASONS } from '../../../common/constants/enums';
import { MAX_CONDITION_DEPTH } from '../validate/ast-schema';

/**
 * OpenAI strict JSON Schema with conditions unrolled to max depth 5.
 * Strict structured outputs reject recursive $ref, so we expand levels.
 *
 * OpenAI structured outputs cap total enum values per schema at 1000.
 * Unrolling depth-5 conditions would multiply `op` enums past that limit,
 * so operators/facts stay plain strings here and Ajv/semantic validation
 * enforces the official operator set after the model responds.
 */
export function buildStrictOpenAiRuleSchema(): Record<string, unknown> {
  let condition: Record<string, unknown> = leafConditionSchema();

  for (let depth = 1; depth <= MAX_CONDITION_DEPTH; depth += 1) {
    condition = {
      anyOf: [
        leafConditionSchema(),
        {
          type: 'object',
          additionalProperties: false,
          required: ['all'],
          properties: {
            all: { type: 'array', items: condition },
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          required: ['any'],
          properties: {
            any: { type: 'array', items: condition },
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          required: ['not'],
          properties: {
            not: condition,
          },
        },
      ],
    };
  }

  return {
    type: 'object',
    additionalProperties: false,
    required: ['when', 'then', 'stop'],
    properties: {
      when: condition,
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
  };
}

function leafConditionSchema(): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['fact', 'op', 'value'],
    properties: {
      fact: { type: 'string' },
      op: { type: 'string' },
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
  };
}
