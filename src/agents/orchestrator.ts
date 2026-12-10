import type {
  AgentActivityEvent,
  CaseNotification,
  DetectiveCase,
  ItemReport,
  PipelineStage,
} from '../types/index.ts';
import { runIntakeAgent } from './intakeAgent.ts';
import { runMatcherAgent } from './matcherAgent.ts';
import { runNotifierAgent } from './notifierAgent.ts';
import { closeHandover, runRecoveryAgent } from './recoveryAgent.ts';
import { generateBlindQuestions, gradeAndDecideVerification } from './verifierAgent.ts';
import { MAX_VERIFICATION_ATTEMPTS } from '../lib/decision.ts';
import { transitionCaseStatus } from '../lib/stateMachine.ts';
import type { AgentApiClient } from '../services/geminiApiClient.ts';

export interface PipelineCallbacks {
  onStageChange: (stage: PipelineStage, statusMessage: string) => void;
  onTimelineEvent: (event: AgentActivityEvent) => void;
}

/**
 * Executes Intake -> Matcher -> Notifier on a newly submitted Lost or Found report.
 * Opens detective cases whenever a hard-filtered candidate scores >= 50.
 */
export async function orchestrateNewReport(params: {
  report: ItemReport;
  existingPool: readonly ItemReport[];
  nextCaseNumber: number;
  callbacks: PipelineCallbacks;
  client?: AgentApiClient;
}): Promise<{
  enrichedReport: ItemReport;
  newCases: DetectiveCase[];
  notifications: CaseNotification[];
}> {
  const { report, existingPool, nextCaseNumber, callbacks, client } = params;
  const tempCaseId = `intake-${report.id}`;

  // 1. Intake Agent
  callbacks.onStageChange('intake', 'Intake Agent inspecting photo and public description...');
  const intakeRes = await runIntakeAgent(tempCaseId, report, client);
  const enrichedReport: ItemReport = {
    ...report,
    title:
      report.title ||
      [intakeRes.extraction.color, intakeRes.extraction.brand, intakeRes.extraction.category]
        .filter(Boolean)
        .join(' '),
    intake: intakeRes.extraction,
  };
  callbacks.onTimelineEvent(intakeRes.event);

  // 2. Matcher Agent
  callbacks.onStageChange(
    'matcher',
    'Matcher Agent running Haversine <= 5 km, time, and category filters...',
  );
  const matchRes = await runMatcherAgent(tempCaseId, enrichedReport, existingPool, client);
  callbacks.onTimelineEvent(matchRes.event);

  const newCases: DetectiveCase[] = [];
  const notifications: CaseNotification[] = [];

  if (matchRes.qualifyingMatches.length > 0) {
    callbacks.onStageChange('notifier', 'Notifier Agent dispatching privacy-safe match alerts...');
    matchRes.qualifyingMatches.forEach((matchItem, idx) => {
      const candidate = existingPool.find((item) => item.id === matchItem.id);
      if (!candidate) return;

      const lostReport = enrichedReport.kind === 'lost' ? enrichedReport : candidate;
      const foundReport = enrichedReport.kind === 'found' ? enrichedReport : candidate;
      const caseNum = `SH-${nextCaseNumber + idx}`;
      const caseId = `case-${caseNum.toLowerCase()}-${Date.now().toString(36)}`;

      const createdCase: DetectiveCase = {
        id: caseId,
        caseNumber: caseNum,
        status: 'CANDIDATES_FOUND',
        lostReport,
        foundReport,
        match: matchItem,
        verification: null,
        handover: null,
        updatedAt: new Date().toISOString(),
      };
      newCases.push(createdCase);

      const notify = runNotifierAgent({
        caseId,
        caseNumber: caseNum,
        status: createdCase.status,
        eventKind: 'match_opened',
        lostReport,
        foundReport,
        scoreLabel: `${matchItem.score}/100`,
      });
      notifications.push(...notify.notifications);
      callbacks.onTimelineEvent(notify.event);
    });
  }

  callbacks.onStageChange('idle', 'Agent pipeline ready.');
  return { enrichedReport, newCases, notifications };
}

/**
 * Transitions CANDIDATES_FOUND -> VERIFYING and generates 3 blind ownership questions.
 */
export async function orchestrateOpenVerification(
  targetCase: DetectiveCase,
  callbacks: PipelineCallbacks,
  client?: AgentApiClient,
): Promise<DetectiveCase> {
  if (targetCase.status === 'VERIFYING' && targetCase.verification) {
    return targetCase;
  }

  callbacks.onStageChange(
    'verifier',
    `Verifier Agent generating 3 blind questions for ${targetCase.caseNumber}...`,
  );
  const qRes = await generateBlindQuestions(targetCase.id, targetCase.foundReport, 1, [], client);
  callbacks.onTimelineEvent(qRes.event);

  const nextStatus = transitionCaseStatus(targetCase.status, 'VERIFYING');
  callbacks.onStageChange('idle', 'Blind verification questions ready.');

  return {
    ...targetCase,
    status: nextStatus,
    verification: {
      questions: qRes.questions,
      attempts: [],
      maxAttempts: MAX_VERIFICATION_ATTEMPTS,
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Grades claimant answers, applies pure TypeScript decide(), notifies both parties,
 * and on VERIFIED automatically triggers Recovery Agent to suggest a safe handover place!
 */
export async function orchestrateVerificationSubmission(
  targetCase: DetectiveCase,
  answers: string[],
  callbacks: PipelineCallbacks,
  client?: AgentApiClient,
): Promise<{
  updatedCase: DetectiveCase;
  notifications: CaseNotification[];
  explanation: string;
}> {
  if (!targetCase.verification) {
    throw new Error('Verification session has not been started for this case.');
  }

  callbacks.onStageChange(
    'verifier',
    `Verifier Agent grading answers semantically for ${targetCase.caseNumber}...`,
  );

  const gradeRes = await gradeAndDecideVerification(
    targetCase.id,
    targetCase.foundReport,
    targetCase.verification,
    answers,
    client,
  );
  callbacks.onTimelineEvent(gradeRes.event);

  const scorePct = `${Math.round(gradeRes.attempt.score * 100)}%`;
  const collectedNotifications: CaseNotification[] = [];

  if (gradeRes.decision === 'RETRY') {
    callbacks.onStageChange('notifier', 'Notifier Agent issuing fresh attempt notice...');
    const notify = runNotifierAgent({
      caseId: targetCase.id,
      caseNumber: targetCase.caseNumber,
      status: targetCase.status,
      eventKind: 'retry',
      lostReport: targetCase.lostReport,
      foundReport: targetCase.foundReport,
      scoreLabel: scorePct,
    });
    collectedNotifications.push(...notify.notifications);
    callbacks.onTimelineEvent(notify.event);
    callbacks.onStageChange('idle', gradeRes.explanation);

    return {
      updatedCase: {
        ...targetCase,
        verification: gradeRes.session,
        updatedAt: new Date().toISOString(),
      },
      notifications: collectedNotifications,
      explanation: gradeRes.explanation,
    };
  }

  if (gradeRes.decision === 'LOCKED' || gradeRes.decision === 'ESCALATED') {
    const nextStatus = transitionCaseStatus(targetCase.status, gradeRes.decision);
    callbacks.onStageChange('notifier', 'Notifier Agent updating parties while keeping contact hidden...');
    const notify = runNotifierAgent({
      caseId: targetCase.id,
      caseNumber: targetCase.caseNumber,
      status: nextStatus,
      eventKind: gradeRes.decision === 'LOCKED' ? 'locked' : 'escalated',
      lostReport: targetCase.lostReport,
      foundReport: targetCase.foundReport,
      scoreLabel: scorePct,
    });
    collectedNotifications.push(...notify.notifications);
    callbacks.onTimelineEvent(notify.event);
    callbacks.onStageChange('idle', gradeRes.explanation);

    return {
      updatedCase: {
        ...targetCase,
        status: nextStatus,
        verification: gradeRes.session,
        updatedAt: new Date().toISOString(),
      },
      notifications: collectedNotifications,
      explanation: gradeRes.explanation,
    };
  }

  // VERIFIED -> Notify with unlocked contact -> Recovery Agent plans safe public handover -> HANDOVER
  const verifiedStatus = transitionCaseStatus(targetCase.status, 'VERIFIED');
  callbacks.onStageChange('notifier', 'Ownership VERIFIED — unlocking contact details...');
  const verifiedNotify = runNotifierAgent({
    caseId: targetCase.id,
    caseNumber: targetCase.caseNumber,
    status: verifiedStatus,
    eventKind: 'verified',
    lostReport: targetCase.lostReport,
    foundReport: targetCase.foundReport,
    scoreLabel: scorePct,
  });
  collectedNotifications.push(...verifiedNotify.notifications);
  callbacks.onTimelineEvent(verifiedNotify.event);

  callbacks.onStageChange('recovery', 'Recovery Agent selecting a safe daytime public handover venue...');
  const recoveryRes = await runRecoveryAgent(
    targetCase.id,
    targetCase.lostReport,
    targetCase.foundReport,
    client,
  );
  callbacks.onTimelineEvent(recoveryRes.event);

  const handoverStatus = transitionCaseStatus(verifiedStatus, 'HANDOVER');
  const handoverNotify = runNotifierAgent({
    caseId: targetCase.id,
    caseNumber: targetCase.caseNumber,
    status: handoverStatus,
    eventKind: 'handover',
    lostReport: targetCase.lostReport,
    foundReport: targetCase.foundReport,
    handover: recoveryRes.plan,
  });
  collectedNotifications.push(...handoverNotify.notifications);
  callbacks.onTimelineEvent(handoverNotify.event);

  callbacks.onStageChange('idle', 'Ownership verified and safe public handover ready.');

  return {
    updatedCase: {
      ...targetCase,
      status: handoverStatus,
      verification: gradeRes.session,
      handover: recoveryRes.plan,
      updatedAt: new Date().toISOString(),
    },
    notifications: collectedNotifications,
    explanation: gradeRes.explanation,
  };
}

/**
 * Transitions HANDOVER -> CLOSED and notifies both parties.
 */
export function orchestrateCloseCase(
  targetCase: DetectiveCase,
  callbacks: PipelineCallbacks,
): { updatedCase: DetectiveCase; notifications: CaseNotification[] } {
  if (!targetCase.handover) {
    throw new Error('Cannot close case without a scheduled handover plan.');
  }
  const closedStatus = transitionCaseStatus(targetCase.status, 'CLOSED');
  const closed = closeHandover(targetCase.id, targetCase.handover);
  callbacks.onTimelineEvent(closed.event);

  const notify = runNotifierAgent({
    caseId: targetCase.id,
    caseNumber: targetCase.caseNumber,
    status: closedStatus,
    eventKind: 'closed',
    lostReport: targetCase.lostReport,
    foundReport: targetCase.foundReport,
  });
  callbacks.onTimelineEvent(notify.event);

  return {
    updatedCase: {
      ...targetCase,
      status: closedStatus,
      handover: closed.plan,
      updatedAt: new Date().toISOString(),
    },
    notifications: notify.notifications,
  };
}
