import { Injectable } from '@nestjs/common';

import type { RawRuleset } from '../../common/types/event.types';

/**
 * The rule compiler.
 *
 * Turns the English of a ruleset into the exact rule language
 * (Night Watch Rule Language §1). The compiler is the only place AI is used:
 * a model links each phrase of a rule text to a keyword of the table, and
 * the engine that runs the compiled rules is plain deterministic code.
 *
 * Phase 01 prepares the seam only — no rule is compiled yet.
 */
@Injectable()
export class CompilerService {
  /**
   * Compiles a ruleset.
   *
   * Throws when the ruleset cannot be compiled; the caller answers
   * `422 COMPILATION_FAILED` (Rule Language §1.8).
   */
  async compile(_ruleset: RawRuleset): Promise<never> {
    throw new Error('Rule compilation is not implemented yet (Phase 02).');
  }
}
