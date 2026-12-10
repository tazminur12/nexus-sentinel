import { EVENT_TYPES, isEventType } from './event-types';

describe('event types', () => {
  it('lists every type of Problem Statement section 7.3', () => {
    expect(EVENT_TYPES).toHaveLength(15);
    expect(EVENT_TYPES).toContain('SESSION_START');
    expect(EVENT_TYPES).toContain('SESSION_END');
    expect(EVENT_TYPES).toContain('RULES_UPDATE');
    expect(EVENT_TYPES).toContain('ANALYST_VERDICT');
  });

  it('recognises a known type', () => {
    expect(isEventType('TRANSFER')).toBe(true);
  });

  it('rejects an unknown type', () => {
    expect(isEventType('CASH_WITHDRAWAL')).toBe(false);
    expect(isEventType(undefined)).toBe(false);
    expect(isEventType(42)).toBe(false);
  });
});
