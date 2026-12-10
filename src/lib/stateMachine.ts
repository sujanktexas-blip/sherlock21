import type { CaseStatus } from '../types/index.ts';

/**
 * Strict directed state machine for Sherlock cases:
 * REPORTED -> CANDIDATES_FOUND -> VERIFYING -> VERIFIED -> HANDOVER -> CLOSED
 * Exception branches: REJECTED, LOCKED, ESCALATED
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<CaseStatus, readonly CaseStatus[]>> = {
  REPORTED: ['CANDIDATES_FOUND', 'REJECTED', 'ESCALATED'],
  CANDIDATES_FOUND: ['VERIFYING', 'REJECTED', 'ESCALATED'],
  VERIFYING: ['VERIFIED', 'LOCKED', 'REJECTED', 'ESCALATED'],
  VERIFIED: ['HANDOVER', 'ESCALATED'],
  HANDOVER: ['CLOSED', 'ESCALATED'],
  CLOSED: [],
  LOCKED: [],
  REJECTED: [],
  ESCALATED: ['CLOSED'],
};

/**
 * Returns true if transitioning from `current` to `next` is permitted.
 */
export function canTransition(current: CaseStatus, next: CaseStatus): boolean {
  if (current === next) {
    return false;
  }
  return ALLOWED_TRANSITIONS[current].includes(next);
}

/**
 * Validates and executes a case state transition.
 * @throws {Error} when the transition is illegal.
 */
export function transitionCaseStatus(current: CaseStatus, next: CaseStatus): CaseStatus {
  if (!canTransition(current, next)) {
    throw new Error(`Illegal case state transition: ${current} -> ${next}`);
  }
  return next;
}
