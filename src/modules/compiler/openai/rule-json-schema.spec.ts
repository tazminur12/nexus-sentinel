import { buildStrictOpenAiRuleSchema } from './rule-json-schema';

function countEnumValues(node: unknown): number {
  if (!node || typeof node !== 'object') {
    return 0;
  }
  if (Array.isArray(node)) {
    return node.reduce<number>((sum, item) => sum + countEnumValues(item), 0);
  }
  const record = node as Record<string, unknown>;
  let total = Array.isArray(record.enum) ? record.enum.length : 0;
  for (const value of Object.values(record)) {
    total += countEnumValues(value);
  }
  return total;
}

describe('buildStrictOpenAiRuleSchema', () => {
  it('stays under OpenAI structured-output enum budget (1000)', () => {
    const schema = buildStrictOpenAiRuleSchema();
    const enumTotal = countEnumValues(schema);
    expect(enumTotal).toBeLessThanOrEqual(1000);
    // decision (3) + reason (6) only — operators validated post-response
    expect(enumTotal).toBe(9);
  });
});
