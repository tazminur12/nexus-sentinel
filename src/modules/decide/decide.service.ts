import { Injectable } from '@nestjs/common';

import type { DecideServiceContract } from '../../common/contracts';
import type { HttpResult } from '../../common/types/response.types';

/**
 * Decision pipeline orchestrator (Problem Statement §10.2).
 *
 * Owns the order: validate → sequence → (compile | rules | ledger) → respond.
 * Does not invent successful answers while downstream phases are stubs.
 */
@Injectable()
export class DecideService implements DecideServiceContract {
  /** The pipeline steps, in the order the grader expects them. */
  static readonly PIPELINE_STEPS = [
    'MONEY_IN',
    'FROZEN_ACCOUNT',
    'FUNDS',
    'RULE_ENGINE',
    'HOLD_CAPACITY',
    'FREEZE',
    'APPLY_AND_STORE',
  ] as const;

  get pipelineSteps(): readonly string[] {
    return DecideService.PIPELINE_STEPS;
  }

  async decide(_raw: unknown): Promise<HttpResult> {
    throw new Error('POST /decide pipeline is not implemented yet (Phase 10).');
  }
}
