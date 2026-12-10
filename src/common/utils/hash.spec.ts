import { canonicalJson, payloadHash } from './hash';

describe('hash utilities', () => {
  describe('canonicalJson', () => {
    it('is independent of key order', () => {
      expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
    });

    it('keeps array order', () => {
      expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
    });

    it('handles primitives and null', () => {
      expect(canonicalJson(null)).toBe('null');
      expect(canonicalJson('text')).toBe('"text"');
      expect(canonicalJson(7)).toBe('7');
    });
  });

  describe('payloadHash', () => {
    it('is stable for equal payloads', () => {
      expect(payloadHash({ a: 1, b: 2 })).toBe(payloadHash({ b: 2, a: 1 }));
    });

    it('differs when the payload differs', () => {
      expect(payloadHash({ a: 1 })).not.toBe(payloadHash({ a: 2 }));
    });

    it('ignores undefined values', () => {
      expect(payloadHash({ a: 1, b: undefined })).toBe(payloadHash({ a: 1 }));
    });
  });
});
