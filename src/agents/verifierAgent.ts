import type {
  AgentActivityEvent,
  DecisionOutcome,
  ItemReport,
  VerificationAttempt,
  VerificationQuestion,
  VerificationSession,
} from '../types/index.ts';
import { type AgentApiClient, geminiApiClient } from '../services/geminiApiClient.ts';
import { MAX_VERIFICATION_ATTEMPTS, decide } from '../lib/decision.ts';

export interface QuestionsOutcome {
  questions: VerificationQuestion[];
  event: AgentActivityEvent;
  offlineFallback: boolean;
}

export interface VerificationGradeOutcome {
  session: VerificationSession;
  attempt: VerificationAttempt;
  decision: DecisionOutcome;
  explanation: string;
  event: AgentActivityEvent;
  offlineFallback: boolean;
}

/**
 * Verifier Agent (Step 1): Generates 3 graded-difficulty questions (easy, medium, hard)
 * strictly from hidden_details without revealing answers. Supports generating fresh
 * questions when retrying a previous attempt.
 */
export async function generateBlindQuestions(
  caseId: string,
  foundReport: ItemReport,
  attemptNumber: number,
  previousQuestions: string[] = [],
  client: AgentApiClient = geminiApiClient,
): Promise<QuestionsOutcome> {
  const hiddenDetails = foundReport.intake?.hidden_details ?? [];
  const { questions, offlineFallback } = await client.generateQuestions({
    category: foundReport.intake?.category ?? 'other',
    publicDescription: foundReport.description,
    hiddenDetails,
    attemptNumber,
    previousQuestions,
  });

  const event: AgentActivityEvent = {
    id: `evt-vq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    caseId,
    agent: 'Verifier Agent',
    action:
      attemptNumber === 1
        ? 'Generated 3 blind ownership questions (easy, medium, hard)'
        : `Generated 3 fresh verification questions for attempt ${attemptNumber}/${MAX_VERIFICATION_ATTEMPTS}`,
    reasoning:
      'Constructed concise (<10 word answer) ownership questions exclusively from photo-only hidden_details without revealing any answers.',
    timestamp: new Date().toISOString(),
    tone: 'neutral',
    offlineFallback,
  };

  return { questions, event, offlineFallback };
}

/**
 * Verifier Agent (Step 2): Sends claimant answers to Gemini for semantic grading
 * (correct | partial | wrong), then delegates the final verdict strictly to the
 * pure TypeScript `decide()` function. On RETRY, automatically fetches fresh questions.
 */
export async function gradeAndDecideVerification(
  caseId: string,
  foundReport: ItemReport,
  currentSession: VerificationSession,
  answers: string[],
  client: AgentApiClient = geminiApiClient,
): Promise<VerificationGradeOutcome> {
  if (currentSession.attempts.length >= currentSession.maxAttempts) {
    throw new Error(
      `Verification is closed after ${currentSession.maxAttempts} attempts for this case.`,
    );
  }

  const nextAttemptNumber = currentSession.attempts.length + 1;
  const { gradedAnswers, summary, offlineFallback } = await client.gradeAnswers({
    caseId,
    hiddenDetails: foundReport.intake?.hidden_details ?? [],
    questions: currentSession.questions,
    answers,
  });

  // Plain TypeScript decision engine (NEVER the LLM)
  const decisionResult = decide(
    gradedAnswers.map((g) => g.grade),
    nextAttemptNumber,
    currentSession.maxAttempts,
  );

  const submittedAt = new Date().toISOString();
  const attempt: VerificationAttempt = {
    attemptNumber: nextAttemptNumber,
    submittedAt,
    answers: gradedAnswers,
    score: decisionResult.score,
    decision: decisionResult.decision,
    summary,
  };

  let nextQuestions = currentSession.questions;
  if (decisionResult.decision === 'RETRY') {
    const priorPrompts = [
      ...currentSession.questions.map((q) => q.prompt),
    ];
    const fresh = await client.generateQuestions({
      category: foundReport.intake?.category ?? 'other',
      publicDescription: foundReport.description,
      hiddenDetails: foundReport.intake?.hidden_details ?? [],
      attemptNumber: nextAttemptNumber + 1,
      previousQuestions: priorPrompts,
    });
    nextQuestions = fresh.questions;
  }

  const updatedSession: VerificationSession = {
    ...currentSession,
    questions: nextQuestions,
    attempts: [...currentSession.attempts, attempt],
  };

  const pct = Math.round(decisionResult.score * 100);
  const tone =
    decisionResult.decision === 'VERIFIED'
      ? 'success'
      : decisionResult.decision === 'LOCKED'
        ? 'danger'
        : 'warning';

  const event: AgentActivityEvent = {
    id: `evt-vg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    caseId,
    agent: 'Verifier Agent',
    action: `Attempt ${nextAttemptNumber}/${currentSession.maxAttempts}: ${decisionResult.decision} (${pct}%)`,
    reasoning: `${summary} ${decisionResult.explanation}`,
    scoreLabel: `${pct}%`,
    timestamp: submittedAt,
    tone,
    offlineFallback,
  };

  return {
    session: updatedSession,
    attempt,
    decision: decisionResult.decision,
    explanation: decisionResult.explanation,
    event,
    offlineFallback,
  };
}
