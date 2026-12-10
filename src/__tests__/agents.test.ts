import { describe, expect, it, vi } from 'vitest';
import type { AgentApiClient } from '../services/geminiApiClient.ts';
import type { ItemReport } from '../types/index.ts';
import { runIntakeAgent } from '../agents/intakeAgent.ts';
import { runMatcherAgent } from '../agents/matcherAgent.ts';
import { generateBlindQuestions } from '../agents/verifierAgent.ts';
import { runNotifierAgent } from '../agents/notifierAgent.ts';
import { closeHandover, runRecoveryAgent } from '../agents/recoveryAgent.ts';
import {
  orchestrateCloseCase,
  orchestrateNewReport,
  orchestrateOpenVerification,
  orchestrateVerificationSubmission,
} from '../agents/orchestrator.ts';

function makeHyderabadReport(overrides: Partial<ItemReport> = {}): ItemReport {
  return {
    id: 'rep-found-hyd-1',
    kind: 'found',
    status: 'open',
    title: 'Tan leather wallet',
    description: 'Bifold tan leather wallet found near HITEC City Metro Station.',
    occurredAt: '2026-05-01T14:30:00.000Z',
    location: {
      name: 'HITEC City Metro Station',
      lat: 17.4486,
      lng: 78.3831,
    },
    photoUrl: '/assets/tan-wallet.jpg',
    photoAlt: 'Tan leather wallet',
    contact: {
      name: 'Ananya Rao',
      email: 'ananya.finder@example.com',
      phone: '+91 98480 11223',
    },
    intake: {
      category: 'wallet',
      brand: 'Da Milano',
      color: 'tan',
      condition: 'gently used',
      distinguishing_marks: ['initials K.R. stamped inside'],
      public_details: ['tan bifold leather', 'silver corner clasp'],
      hidden_details: ['initials K.R. stamped inside', 'folded Charminar postcard in slot'],
    },
    createdAt: '2026-05-01T14:35:00.000Z',
    ...overrides,
  };
}

function createMockClient(): AgentApiClient {
  return {
    analyzeIntake: vi.fn().mockResolvedValue({
      offlineFallback: false,
      extraction: {
        category: 'wallet',
        brand: 'Da Milano',
        color: 'tan',
        condition: 'good',
        distinguishing_marks: ['initials K.R. inside'],
        public_details: ['tan leather bifold'],
        hidden_details: ['initials K.R. inside', 'metro smart card inside'],
      },
    }),
    scoreMatches: vi.fn().mockResolvedValue({
      offlineFallback: false,
      matches: [
        {
          id: 'rep-found-hyd-1',
          score: 91,
          reasons_for: ['Same brand Da Milano', 'Found 400 m away 30 min later'],
          reasons_against: [],
          distanceKm: 0.4,
          timeDeltaHours: 0.5,
        },
      ],
    }),
    generateQuestions: vi.fn().mockResolvedValue({
      offlineFallback: false,
      questions: [
        { id: 'q1', difficulty: 'easy', prompt: 'What brand is embossed on the wallet?' },
        { id: 'q2', difficulty: 'medium', prompt: 'Which initials are stamped inside?' },
        { id: 'q3', difficulty: 'hard', prompt: 'What postcard is folded in the back slot?' },
      ],
    }),
    gradeAnswers: vi.fn().mockResolvedValue({
      offlineFallback: false,
      summary: 'Claimant accurately recalled all hidden evidence traits.',
      gradedAnswers: [
        { questionId: 'q1', difficulty: 'easy', claimantAnswer: 'Da Milano', grade: 'correct', feedback: 'Exact match' },
        { questionId: 'q2', difficulty: 'medium', claimantAnswer: 'K.R.', grade: 'correct', feedback: 'Exact match' },
        { questionId: 'q3', difficulty: 'hard', claimantAnswer: 'Charminar postcard', grade: 'correct', feedback: 'Exact match' },
      ],
    }),
    planRecovery: vi.fn().mockResolvedValue({
      offlineFallback: false,
      plan: {
        placeName: 'Inorbit Mall Cyberabad Information Desk',
        areaHint: 'Madhapur, Hyderabad (17.43, 78.39)',
        daytimeWindow: '11:00 AM – 4:00 PM IST',
        safetyNotes: ['Meet at the staffed ground-floor help desk', 'Inspect item before confirming handover'],
      },
    }),
    transcribeVoiceReport: vi.fn(),
    resetServerLimits: vi.fn(),
    clearCaches: vi.fn(),
  };
}

describe('multi-agent pipeline (all Gemini API calls mocked)', () => {
  it('Intake Agent extracts structured traits and records sealed hidden details', async () => {
    const client = createMockClient();
    const report = makeHyderabadReport({ kind: 'lost', id: 'rep-lost-1' });
    const res = await runIntakeAgent('case-test-1', report, client);

    expect(client.analyzeIntake).toHaveBeenCalledTimes(1);
    expect(res.extraction.category).toBe('wallet');
    expect(res.extraction.hidden_details).toHaveLength(2);
    expect(res.event.agent).toBe('Intake Agent');
    expect(res.event.action).toContain('2 private photo details sealed');
  });

  it('Matcher Agent skips LLM calls completely when hard filters eliminate all candidates', async () => {
    const client = createMockClient();
    const lost = makeHyderabadReport({
      id: 'rep-lost-far',
      kind: 'lost',
      occurredAt: '2026-05-01T14:00:00.000Z',
      location: { name: 'Shamshabad Airport', lat: 17.2403, lng: 78.4294 },
    });
    const found = makeHyderabadReport({
      id: 'rep-found-hyd-1',
      kind: 'found',
      occurredAt: '2026-05-01T14:30:00.000Z',
    });

    const res = await runMatcherAgent('case-far', lost, [found], client);
    expect(res.sentToLlmCount).toBe(0);
    expect(res.qualifyingMatches).toEqual([]);
    expect(client.scoreMatches).not.toHaveBeenCalled();
    expect(res.event.action).toContain('0 LLM calls made');
  });

  it('Matcher Agent forwards only hard-filtered candidates to LLM and filters score >= 50', async () => {
    const client = createMockClient();
    const lost = makeHyderabadReport({
      id: 'rep-lost-near',
      kind: 'lost',
      occurredAt: '2026-05-01T14:00:00.000Z',
      location: { name: 'Madhapur Main Road', lat: 17.445, lng: 78.385 },
    });
    const found = makeHyderabadReport({ id: 'rep-found-hyd-1', kind: 'found' });

    const res = await runMatcherAgent('case-near', lost, [found], client);
    expect(res.sentToLlmCount).toBe(1);
    expect(client.scoreMatches).toHaveBeenCalledTimes(1);
    expect(res.qualifyingMatches).toHaveLength(1);
    expect(res.qualifyingMatches[0].score).toBe(91);
  });

  it('Verifier Agent generates 3 blind questions with easy/medium/hard difficulty', async () => {
    const client = createMockClient();
    const found = makeHyderabadReport();
    const res = await generateBlindQuestions('case-v1', found, 1, [], client);
    expect(res.questions.map((q) => q.difficulty)).toEqual(['easy', 'medium', 'hard']);
    expect(res.event.agent).toBe('Verifier Agent');
  });

  it('Recovery Agent plans a daytime Hyderabad public handover and closes cleanly', async () => {
    const client = createMockClient();
    const lost = makeHyderabadReport({ id: 'lost-1', kind: 'lost' });
    const found = makeHyderabadReport({ id: 'found-1', kind: 'found' });

    const planned = await runRecoveryAgent('case-rec-1', lost, found, client);
    expect(planned.plan.placeName).toContain('Inorbit Mall');
    expect(planned.event.tone).toBe('success');

    const closed = closeHandover('case-rec-1', planned.plan);
    expect(closed.plan.confirmedAt).toBeTruthy();
    expect(closed.event.action).toContain('CLOSED');
  });

  it('runs the full end-to-end orchestration from report intake to verified handover and close', async () => {
    const client = createMockClient();
    const stages: string[] = [];
    const timelineAgents: string[] = [];
    const callbacks = {
      onStageChange: (stage: string) => stages.push(stage),
      onTimelineEvent: (evt: { agent: string }) => timelineAgents.push(evt.agent),
    };

    const existingFound = makeHyderabadReport({
      id: 'rep-found-hyd-1',
      kind: 'found',
      occurredAt: '2026-05-01T14:30:00.000Z',
    });
    const incomingLost = makeHyderabadReport({
      id: 'rep-lost-hyd-1',
      kind: 'lost',
      title: '',
      occurredAt: '2026-05-01T14:00:00.000Z',
      location: { name: 'Durgam Cheruvu', lat: 17.444, lng: 78.387 },
      contact: { name: 'Karthik Reddy', email: 'karthik@example.com', phone: '+91 90000 11111' },
    });

    // 1. Intake -> Matcher -> Notifier
    const created = await orchestrateNewReport({
      report: incomingLost,
      existingPool: [existingFound],
      nextCaseNumber: 501,
      callbacks,
      client,
    });
    expect(created.newCases).toHaveLength(1);
    expect(created.newCases[0].status).toBe('CANDIDATES_FOUND');
    expect(created.notifications.every((n) => n.includesContact === false)).toBe(true);

    // 2. Open blind verification (CANDIDATES_FOUND -> VERIFYING)
    const verifyingCase = await orchestrateOpenVerification(created.newCases[0], callbacks, client);
    expect(verifyingCase.status).toBe('VERIFYING');
    expect(verifyingCase.verification?.questions).toHaveLength(3);

    // 3. Submit answers -> VERIFIED -> Recovery -> HANDOVER
    const submitted = await orchestrateVerificationSubmission(
      verifyingCase,
      ['Da Milano', 'K.R.', 'Charminar postcard'],
      callbacks,
      client,
    );
    expect(submitted.updatedCase.status).toBe('HANDOVER');
    expect(submitted.updatedCase.handover?.placeName).toContain('Inorbit Mall');
    expect(submitted.notifications.some((n) => n.includesContact === true)).toBe(true);

    // 4. Close handover (HANDOVER -> CLOSED)
    const closed = orchestrateCloseCase(submitted.updatedCase, callbacks);
    expect(closed.updatedCase.status).toBe('CLOSED');
    expect(closed.updatedCase.handover?.confirmedAt).toBeTruthy();
    expect(timelineAgents).toEqual(
      expect.arrayContaining(['Intake Agent', 'Matcher Agent', 'Verifier Agent', 'Notifier Agent', 'Recovery Agent']),
    );
    expect(stages).toContain('idle');
  });

  it('Notifier Agent handles handover and closed lifecycle notifications properly', () => {
    const lost = makeHyderabadReport({ id: 'l-1', kind: 'lost' });
    const found = makeHyderabadReport({ id: 'f-1', kind: 'found' });
    const closedNotif = runNotifierAgent({
      caseId: 'c-1',
      caseNumber: 'SH-502',
      status: 'CLOSED',
      eventKind: 'closed',
      lostReport: lost,
      foundReport: found,
    });
    expect(closedNotif.notifications).toHaveLength(1);
    expect(closedNotif.notifications[0].recipient).toBe('both');
    expect(closedNotif.event.tone).toBe('success');
  });
});
