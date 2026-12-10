import { createHash } from 'node:crypto';

import { COMPILER_SPEC_VERSION } from '../../../common/types/rule.types';
import type { CompiledRule } from '../../../common/types/rule.types';

/** Cache of validated compiled rule bodies keyed by text + compiler spec. */
export class CompilationCache {
  private readonly entries = new Map<string, CompiledRuleBody>();

  static cacheKey(text: string): string {
    return createHash('sha256')
      .update(COMPILER_SPEC_VERSION)
      .update('\0')
      .update(text)
      .digest('hex');
  }

  get(text: string): CompiledRuleBody | undefined {
    return this.entries.get(CompilationCache.cacheKey(text));
  }

  set(text: string, body: CompiledRuleBody): void {
    this.entries.set(CompilationCache.cacheKey(text), body);
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }
}

/** AI/deterministic output without metadata (id/priority/enabled). */
export interface CompiledRuleBody {
  when: CompiledRule['when'];
  then: CompiledRule['then'];
  stop: boolean;
}
