import { Injectable, Logger } from '@nestjs/common';

import type { CompilerServiceContract } from '../../common/contracts';
import { HTTP_UNPROCESSABLE } from '../../common/constants/protocol';
import { ApiError } from '../../common/filters/api-exception.filter';
import type {
  CompiledRule,
  CompiledRuleset,
  RawRule,
  RawRuleset,
} from '../../common/types/rule.types';
import {
  CompilationCache,
  type CompiledRuleBody,
} from './cache/compilation-cache';
import {
  OPENAI_MIN_CALL_BUDGET_MS,
  OpenAiRuleCompiler,
} from './openai/openai-rule-compiler';
import { tryDeterministicCompile } from './parse/deterministic-parser';
import { mapPool } from './utils/map-pool';
import { validateCompiledRuleAst } from './validate/ast-schema';
import { validateCompiledRuleSemantics } from './validate/semantic-validate';

/** Max parallel OpenAI rule compilations within one ruleset (bounded). */
const COMPILE_CONCURRENCY = 4;

/** One validation-retry against the model after a bad AST — only if budget remains. */
const AI_VALIDATION_RETRIES = 1;

/** Minimum remaining ms required to attempt an AST repair call. */
const MIN_BUDGET_FOR_REPAIR_MS = OPENAI_MIN_CALL_BUDGET_MS + 500;

/**
 * Hybrid natural-language rule compiler (Rule Language §1).
 *
 * Pipeline per rule text:
 * 1. Cache hit (text + COMPILER_SPEC_VERSION)
 * 2. Deterministic parse when unambiguous
 * 3. OpenAI structured output
 * 4. Structural + semantic AST validation (with one AI repair attempt)
 *
 * Ruleset compilation is atomic: any rule failure → entire compile throws
 * `422 COMPILATION_FAILED` and nothing partial is returned to callers.
 */
@Injectable()
export class CompilerService implements CompilerServiceContract {
  private readonly logger = new Logger(CompilerService.name);
  private readonly cache = new CompilationCache();

  constructor(private readonly openAiCompiler: OpenAiRuleCompiler) {}

  /** Exposed for tests — same cache instance the service uses. */
  getCacheSize(): number {
    return this.cache.size;
  }

  clearCache(): void {
    this.cache.clear();
  }

  async compile(ruleset: RawRuleset, deadline: number): Promise<CompiledRuleset> {
    try {
      this.assertRulesetMetadata(ruleset);

      const rules = await mapPool(
        ruleset.rules,
        COMPILE_CONCURRENCY,
        async (rule) => this.compileOneRule(rule, deadline),
      );

      return {
        version: ruleset.version,
        default: {
          decision: ruleset.default.decision,
          reason: ruleset.default.reason,
        },
        rules,
      };
    } catch (error) {
      if (error instanceof ApiError && error.code === 'COMPILATION_FAILED') {
        throw error;
      }

      this.logger.warn(
        `Ruleset compilation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ApiError('COMPILATION_FAILED', HTTP_UNPROCESSABLE);
    }
  }

  private assertRulesetMetadata(ruleset: RawRuleset): void {
    if (!ruleset || typeof ruleset !== 'object') {
      throw new Error('Ruleset is missing');
    }

    if (typeof ruleset.version !== 'string' || ruleset.version.length === 0) {
      throw new Error('Ruleset version is invalid');
    }

    if (!ruleset.default || typeof ruleset.default !== 'object') {
      throw new Error('Ruleset default is invalid');
    }

    if (!Array.isArray(ruleset.rules)) {
      throw new Error('Ruleset rules must be an array');
    }
  }

  private async compileOneRule(
    rule: RawRule,
    deadline: number,
  ): Promise<CompiledRule> {
    if (deadline - Date.now() <= 0) {
      throw new Error(`Deadline exceeded compiling rule ${rule.id}`);
    }

    if (typeof rule.text !== 'string' || rule.text.trim().length === 0) {
      throw new Error(`Rule ${rule.id} has empty text`);
    }

    const cached = this.cache.get(rule.text);
    if (cached) {
      return attachMetadata(rule, cached);
    }

    const body = await this.compileRuleBody(rule.text, deadline);
    this.cache.set(rule.text, body);
    return attachMetadata(rule, body);
  }

  private async compileRuleBody(
    text: string,
    deadline: number,
  ): Promise<CompiledRuleBody> {
    const deterministic = tryDeterministicCompile(text);
    if (deterministic) {
      const validated = this.validateBody(deterministic);
      if (validated) {
        return validated;
      }
    }

    return this.compileWithOpenAi(text, deadline);
  }

  private async compileWithOpenAi(
    text: string,
    deadline: number,
  ): Promise<CompiledRuleBody> {
    let lastErrors: string[] = [];

    for (let attempt = 0; attempt <= AI_VALIDATION_RETRIES; attempt += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error('Deadline exceeded during OpenAI compilation');
      }

      // Repair attempt only when enough budget remains for another full call.
      if (attempt > 0 && remaining < MIN_BUDGET_FOR_REPAIR_MS) {
        throw new Error(
          `AST validation failed and deadline too close for repair: ${lastErrors.join('; ')}`,
        );
      }

      const raw = await this.openAiCompiler.compileText(
        text,
        deadline,
        attempt === 0 ? undefined : lastErrors,
      );

      const validated = this.validateBody(raw);
      if (validated) {
        return validated;
      }

      const ast = validateCompiledRuleAst(raw);
      const semantic = validateCompiledRuleSemantics(
        raw as CompiledRuleBody,
      );
      lastErrors = [...ast.errors, ...semantic.errors];
    }

    throw new Error(
      `AST validation failed after retries: ${lastErrors.join('; ')}`,
    );
  }

  private validateBody(raw: unknown): CompiledRuleBody | null {
    const ast = validateCompiledRuleAst(raw);
    if (!ast.ok) {
      return null;
    }

    const semantic = validateCompiledRuleSemantics(raw as CompiledRuleBody);
    if (!semantic.ok || !semantic.normalized) {
      return null;
    }

    return semantic.normalized;
  }
}

function attachMetadata(rule: RawRule, body: CompiledRuleBody): CompiledRule {
  return {
    id: rule.id,
    priority: rule.priority,
    enabled: rule.enabled,
    when: body.when,
    then: body.then,
    stop: body.stop,
  };
}
