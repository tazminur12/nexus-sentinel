import type { CompiledRuleset, RawRuleset } from '../../common/types/rule.types';

/**
 * Session coordination for COMPILATION_FAILED (Rule Language §1.8).
 *
 * The compiler itself is atomic: it either returns a full {@link CompiledRuleset}
 * or throws `422 COMPILATION_FAILED`. Sessions / Decide apply the night-side
 * fallback below — never partially activate a failed ruleset.
 */
export type CompilationApplyResult =
  | { ok: true; compiled: CompiledRuleset }
  | {
      ok: false;
      /** Keep previous rules on failed RULES_UPDATE; null on failed SESSION_START. */
      compiled_rules: CompiledRuleset | null;
    };

/**
 * Decide what becomes the live compiled rules after a compile attempt.
 *
 * - SESSION_START failure → `compiled_rules: null` (config/accounts remain;
 *   events that reach the engine use the input ruleset default — Phase 10).
 * - RULES_UPDATE failure → retain `previous`.
 */
export function resolveCompiledRulesAfterAttempt(input: {
  kind: 'SESSION_START' | 'RULES_UPDATE';
  previous: CompiledRuleset | null;
  attempt: { ok: true; compiled: CompiledRuleset } | { ok: false };
  /** Default block from the ruleset that failed to compile (for logging / Phase 10). */
  failedRuleset?: RawRuleset;
}): CompilationApplyResult {
  if (input.attempt.ok) {
    return { ok: true, compiled: input.attempt.compiled };
  }

  if (input.kind === 'RULES_UPDATE') {
    return { ok: false, compiled_rules: input.previous };
  }

  return { ok: false, compiled_rules: null };
}
