import type { AnswerGrade, DecisionOutcome } from '../types/index.ts';

/** Maximum ownership verification attempts allowed per case. */
export const MAX_VERIFICATION_ATTEMPTS = 3;

/** Score threshold (0.0 - 1.0) required to pass ownership verification. */
export const VERIFIED_THRESHOLD = 0.8;

/** Threshold below which a 3rd failed attempt locks the claim rather than escalating. */
export const LOCKED_THRESHOLD = 0.5;

const GRADE_POINTS: Readonly<Record<AnswerGrade, number>> = {
  correct: 1,
  partial: 0.5,
  wrong: 0,
};

export interface DecisionResult {
  score: number; // 0.0 to 1.0
  decision: DecisionOutcome;
  attemptsUsed: number;
  attemptsRemaining: number;
  explanation: string;
}

/**
 * Converts graded answer labels (correct=1, partial=0.5, wrong=0) into an averaged score [0, 1].
 */
export function computeVerificationScore(grades: readonly AnswerGrade[]): number {
  if (grades.length === 0) {
    return 0;
  }
  const total = grades.reduce((sum, grade) => sum + GRADE_POINTS[grade], 0);
  return Math.round((total / grades.length) * 1000) / 1000;
}

/**
 * Pure deterministic decision engine (never delegated to the LLM):
 * - score = average(correct=1, partial=0.5, wrong=0)
 * - score >= 0.8 => VERIFIED
 * - score < 0.8 and attemptNumber < 3 => RETRY (fresh questions)
 * - score < 0.8 and attemptNumber >= 3 => LOCKED (< 0.5) or ESCALATED (0.5 - 0.79)
 */
export function decide(
  grades: readonly AnswerGrade[],
  attemptNumber: number,
  maxAttempts: number = MAX_VERIFICATION_ATTEMPTS,
): DecisionResult {
  const safeAttempt = Math.max(1, Math.floor(attemptNumber));
  const score = computeVerificationScore(grades);
  const attemptsRemaining = Math.max(0, maxAttempts - safeAttempt);

  if (score >= VERIFIED_THRESHOLD) {
    return {
      score,
      decision: 'VERIFIED',
      attemptsUsed: safeAttempt,
      attemptsRemaining,
      explanation: `Verification passed with score ${Math.round(score * 100)}% (threshold 80%). Finder contact and handover planning are now unlocked.`,
    };
  }

  if (safeAttempt < maxAttempts) {
    return {
      score,
      decision: 'RETRY',
      attemptsUsed: safeAttempt,
      attemptsRemaining,
      explanation: `Score ${Math.round(score * 100)}% is below 80%. You have ${attemptsRemaining} attempt${attemptsRemaining === 1 ? '' : 's'} remaining with fresh questions.`,
    };
  }

  if (score < LOCKED_THRESHOLD) {
    return {
      score,
      decision: 'LOCKED',
      attemptsUsed: safeAttempt,
      attemptsRemaining: 0,
      explanation: `Final attempt scored ${Math.round(score * 100)}% (below 50%). Claim is locked to protect the item and finder privacy.`,
    };
  }

  return {
    score,
    decision: 'ESCALATED',
    attemptsUsed: safeAttempt,
    attemptsRemaining: 0,
    explanation: `Final attempt scored ${Math.round(score * 100)}% (50–79% partial match). Case has been escalated for human review while keeping finder contact hidden.`,
  };
}
