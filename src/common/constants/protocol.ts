/**
 * Grader-facing limits.
 *
 * Sources: Night Watch Problem Statement §5.1 (HTTP behaviour) and §6.2
 * (timing). These are protocol constants, not session configuration.
 */

/** HTTP status the grader accepts as "an error" (§8.4). */
export const HTTP_BAD_REQUEST = 400;
export const HTTP_CONFLICT = 409;
export const HTTP_UNPROCESSABLE = 422;

/** Per-request budget for `/decide` (§6.2). */
export const DECIDE_TIMEOUT_MS = 8_000;

/** How long the grader waits for `/health` to answer (§5, §6.2). */
export const HEALTH_READINESS_TIMEOUT_MS = 90_000;

/** Reason codes the grader expects on an empty rule set. */
export const NO_REASON_CODES = ['NONE'] as const;
