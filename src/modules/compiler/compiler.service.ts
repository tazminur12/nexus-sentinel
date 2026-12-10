import { Injectable } from '@nestjs/common';

import type { CompilerServiceContract } from '../../common/contracts';
import type { CompiledRuleset, RawRuleset } from '../../common/types/rule.types';

/**
 * Rule compiler (Night Watch Rule Language §1).
 *
 * Turns English ruleset text into the exact AST. The only place AI is used.
 * Rejects with `422 COMPILATION_FAILED` when compilation fails (RL §1.8).
 */
@Injectable()
export class CompilerService implements CompilerServiceContract {
  async compile(_ruleset: RawRuleset, _deadline: number): Promise<CompiledRuleset> {
    throw new Error('Rule compilation is not implemented yet (Phase 04).');
  }
}
