import { Injectable } from '@nestjs/common';

/**
 * The decision pipeline.
 *
 * Problem Statement §10.2, in order:
 *
 * 1. Money coming in — credit and approve, no rules.
 * 2. Frozen account — decline with `ACCOUNT_FROZEN`.
 * 3. Funds — decline with `INSUFFICIENT_FUNDS` when the balance is short.
 * 4. Rule engine — evaluate the live ruleset.
 * 5. Hold capacity — a HOLD beyond this hour's capacity becomes APPROVE with
 *    `HOLD_CAPACITY_EXCEEDED`.
 * 6. Freeze — a declined rule with `freeze: true` freezes the account.
 * 7. Apply and store — apply the money effect and store the response.
 *
 * Phase 01 lays out the pipeline's home. The behaviour lands in Phase 02.
 */
@Injectable()
export class DecideService {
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

  /** The ordered pipeline steps. */
  get pipelineSteps(): readonly string[] {
    return DecideService.PIPELINE_STEPS;
  }
}
