import { Injectable } from '@nestjs/common';

import { DECIDE_TIMEOUT_MS } from '../../common/constants/protocol';
import type { DecideServiceContract } from '../../common/contracts';
import { ApiError } from '../../common/filters/api-exception.filter';
import type {
  Event,
  RulesUpdateEvent,
  SessionStartEvent,
} from '../../common/types/event.types';
import {
  ACK_RESPONSE,
  type DecideResponse,
  type HttpResult,
} from '../../common/types/response.types';
import type {
  CompiledRuleset,
  FactMap,
  RuleResult,
} from '../../common/types/rule.types';
import type { SessionState } from '../../common/types/session.types';
import { CompilerService } from '../compiler/compiler.service';
import { FeaturesService } from '../features/features.service';
import { LedgerService } from '../ledger/ledger.service';
import { collectFactsFromEnabledRules } from '../rules/fact-collector';
import { RulesService } from '../rules/rules.service';
import { SequencerService } from '../sequencer/sequencer.service';
import { SessionsService } from '../sessions/sessions.service';
import { ValidationService } from '../validation/validation.service';

/**
 * Decision pipeline orchestrator (Problem Statement §10.2).
 *
 * validate → sequence → compile | ledger | features+rules → history.
 * OpenAI only via CompilerService on SESSION_START / RULES_UPDATE.
 */
@Injectable()
export class DecideService implements DecideServiceContract {
  static readonly PIPELINE_STEPS = [
    'MONEY_IN',
    'FROZEN_ACCOUNT',
    'FUNDS',
    'RULE_ENGINE',
    'HOLD_CAPACITY',
    'FREEZE',
    'APPLY_AND_STORE',
  ] as const;

  constructor(
    private readonly validation: ValidationService,
    private readonly sessions: SessionsService,
    private readonly sequencer: SequencerService,
    private readonly compiler: CompilerService,
    private readonly features: FeaturesService,
    private readonly rules: RulesService,
    private readonly ledger: LedgerService,
  ) {}

  get pipelineSteps(): readonly string[] {
    return DecideService.PIPELINE_STEPS;
  }

  async decide(raw: unknown): Promise<HttpResult> {
    const deadline = Date.now() + DECIDE_TIMEOUT_MS;
    const event = this.validation.validateStructure(raw);
    this.validation.validateContext(
      event,
      this.sessions.snapshot(event.session_id) ?? null,
    );

    return this.sequencer.submit(event, (admitted) =>
      this.processAdmitted(admitted, deadline),
    );
  }

  private async processAdmitted(
    event: Event,
    deadline: number,
  ): Promise<HttpResult> {
    switch (event.type) {
      case 'SESSION_START':
        return this.processSessionStart(event, deadline);
      case 'RULES_UPDATE':
        return this.processRulesUpdate(event, deadline);
      case 'SESSION_END':
        return this.processSessionEnd(event);
      case 'ANALYST_VERDICT':
        return this.processVerdict(event);
      default:
        return this.processTransactional(event);
    }
  }

  private async processSessionStart(
    event: SessionStartEvent,
    deadline: number,
  ): Promise<HttpResult> {
    this.sessions.create(event.session_id, event.config);

    try {
      const compiled = await this.compiler.compile(
        event.config.rules,
        deadline,
      );
      this.sessions.setCompiledRules(event.session_id, compiled);
    } catch (error) {
      this.sessions.appendHistory(event.session_id, event);
      return compilationFailedResult(error);
    }

    this.sessions.appendHistory(event.session_id, event);
    return ackResult();
  }

  private async processRulesUpdate(
    event: RulesUpdateEvent,
    deadline: number,
  ): Promise<HttpResult> {
    const state = requireState(this.sessions, event.session_id);
    const previous = state.compiled_rules;

    try {
      const compiled = await this.compiler.compile(event.rules, deadline);
      this.sessions.setCompiledRules(event.session_id, compiled);
    } catch (error) {
      // Atomic failure: retain previous ruleset (RL §1.8).
      if (previous) {
        this.sessions.setCompiledRules(event.session_id, previous);
      } else {
        state.compiled_rules = null;
      }
      this.sessions.appendHistory(event.session_id, event);
      return compilationFailedResult(error);
    }

    this.sessions.appendHistory(event.session_id, event);
    return ackResult();
  }

  private processSessionEnd(event: Event): HttpResult {
    this.sessions.end(event.session_id);
    this.sessions.appendHistory(event.session_id, event);
    return ackResult();
  }

  private processVerdict(event: Event): HttpResult {
    const state = requireState(this.sessions, event.session_id);
    const body = this.ledger.verdict(event, state);
    this.sessions.appendHistory(event.session_id, event);
    return { status: 200, body };
  }

  private processTransactional(event: Event): HttpResult {
    const state = requireState(this.sessions, event.session_id);
    const snapshot = this.sessions.snapshot(event.session_id);
    if (!snapshot) {
      throw new ApiError('UNKNOWN_SESSION', 400);
    }

    const precheck = this.ledger.precheck(event, snapshot);

    switch (precheck.kind) {
      case 'NON_MONEY': {
        this.sessions.appendHistory(event.session_id, event);
        return ackResult();
      }
      case 'VERDICT': {
        // Handled by dedicated branch; defensive.
        const body = this.ledger.verdict(event, state);
        this.sessions.appendHistory(event.session_id, event);
        return { status: 200, body };
      }
      case 'MONEY_IN': {
        const body = this.ledger.apply(
          event,
          {
            decision: 'APPROVE',
            reason_codes: ['NONE'],
            matched_rules: [],
            freeze: false,
            explanation: 'APPROVE money-in; rules not evaluated.',
          },
          state,
        );
        this.sessions.appendHistory(event.session_id, event);
        return { status: 200, body };
      }
      case 'ACCOUNT_FROZEN': {
        const body = this.ledger.apply(
          event,
          {
            decision: 'DECLINE',
            reason_codes: ['ACCOUNT_FROZEN'],
            matched_rules: [],
            freeze: false,
            explanation: 'DECLINE: account is frozen.',
          },
          state,
        );
        this.sessions.appendHistory(event.session_id, event);
        return { status: 200, body };
      }
      case 'INSUFFICIENT_FUNDS': {
        const body = this.ledger.apply(
          event,
          {
            decision: 'DECLINE',
            reason_codes: ['INSUFFICIENT_FUNDS'],
            matched_rules: [],
            freeze: false,
            explanation: 'DECLINE: insufficient available funds.',
          },
          state,
        );
        this.sessions.appendHistory(event.session_id, event);
        return { status: 200, body };
      }
      case 'EVALUATE': {
        const body = this.evaluateAndApply(event, state);
        this.sessions.appendHistory(event.session_id, event);
        return { status: 200, body };
      }
      default:
        throw new Error(`Unhandled ledger precheck: ${JSON.stringify(precheck)}`);
    }
  }

  private evaluateAndApply(
    event: Event,
    state: SessionState,
  ): DecideResponse {
    const snapshot = this.sessions.snapshot(event.session_id);
    if (!snapshot) {
      throw new ApiError('UNKNOWN_SESSION', 400);
    }

    const ruleset = this.sessions.getEffectiveRuleset(event.session_id);
    if (!ruleset) {
      throw new ApiError('UNKNOWN_SESSION', 400);
    }

    const ruleResult = this.runRules(event, snapshot, ruleset);
    const facts = stripEventFacts(ruleResult.facts);

    return this.ledger.apply(
      event,
      {
        decision: ruleResult.decision,
        reason_codes: ruleResult.reason_codes,
        matched_rules: ruleResult.matched_rules,
        freeze: ruleResult.freeze,
        facts,
        explanation: buildExplanation(ruleResult, facts),
      },
      state,
    );
  }

  private runRules(
    event: Event,
    snapshot: NonNullable<ReturnType<SessionsService['snapshot']>>,
    ruleset: CompiledRuleset,
  ): RuleResult {
    const requested = collectFactsFromEnabledRules(ruleset.rules);
    const resolved = this.features.resolve(event, snapshot, requested);

    return this.rules.evaluate(
      ruleset,
      (fact) =>
        Object.prototype.hasOwnProperty.call(resolved, fact)
          ? resolved[fact]
          : null,
    );
  }
}

function requireState(
  sessions: SessionsService,
  sessionId: string,
): SessionState {
  const state = sessions.get(sessionId);
  if (!state) {
    throw new ApiError('UNKNOWN_SESSION', 400);
  }
  return state;
}

function ackResult(): HttpResult {
  return {
    status: 200,
    body: {
      decision: ACK_RESPONSE.decision,
      reason_codes: [...ACK_RESPONSE.reason_codes],
      matched_rules: [],
      actions: [],
    },
  };
}

function compilationFailedResult(error: unknown): HttpResult {
  if (error instanceof ApiError && error.code === 'COMPILATION_FAILED') {
    return { status: 422, body: { error: 'COMPILATION_FAILED' } };
  }

  // Compiler wraps unexpected failures as COMPILATION_FAILED; rethrow others.
  if (error instanceof ApiError) {
    throw error;
  }

  return { status: 422, body: { error: 'COMPILATION_FAILED' } };
}

/** HTTP facts must not echo `event.*` paths (PS §8.2). */
function stripEventFacts(facts: FactMap): FactMap {
  const out: FactMap = {};
  for (const [key, value] of Object.entries(facts)) {
    if (!key.startsWith('event.')) {
      out[key] = value;
    }
  }
  return out;
}

function buildExplanation(result: RuleResult, facts: FactMap): string {
  if (result.matched_rules.length === 0) {
    return `Default ${result.decision} (${result.reason_codes.join(', ')}).`;
  }

  const factParts = Object.entries(facts)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');

  return `${result.decision} by ${result.matched_rules.join(', ')} (${result.reason_codes.join(', ')})${
    factParts ? `; facts: ${factParts}` : ''
  }.`;
}
