import { describe, expect, it, vi } from 'vitest';
import type { CaseStatus, ItemReport, VerificationSession } from '../types/index.ts';
import type { AgentApiClient } from '../services/geminiApiClient.ts';
import {
  MAX_VERIFICATION_ATTEMPTS,
  computeVerificationScore,
  decide,
} from '../lib/decision.ts';
import { canTransition, transitionCaseStatus } from '../lib/stateMachine.ts';
import { canRevealContactInfo, toPublicReportView } from '../lib/privacy.ts';
import { gradeAndDecideVerification } from '../agents/verifierAgent.ts';
import { runNotifierAgent } from '../agents/notifierAgent.ts';

function sampleReport(kind: 'lost' | 'found'): ItemReport {
  return {
    id: `rep-${kind}`,
    kind,
    status: 'open',
    title: 'Silver headphones',
    description: 'Over-ear wireless headphones with carrying case.',
    occurredAt: '2026-05-01T14:00:00.000Z',
    location: {
      name: 'Central Library',
      lat: 37.779345,
      lng: -122.415872,
    },
    photoUrl: '/src/assets/images/evidence_silver_headphones_1796880983754.jpg',
    photoAlt: 'Silver headphones',
    contact: {
      name: kind === 'found' ? 'Secret Finder' : 'Claimant Owner',
      email: kind === 'found' ? 'finder.private@example.com' : 'owner@example.com',
      phone: kind === 'found' ? '+1 415-555-9999' : '+1 415-555-1111',
    },
    intake: {
      category: 'headphones',
      brand: 'Sony',
      color: 'silver',
      public_details: ['silver ear cups'],
      hidden_details: ['tiny yellow dot sticker inside left cup', 'frayed USB-C cable inside pouch'],
    },
    createdAt: '2026-05-01T14:05:00.000Z',
  };
}

describe('case state machine transitions', () => {
  it('allows the full verified recovery lifecycle from REPORTED to CLOSED', () => {
    let status: CaseStatus = 'REPORTED';
    status = transitionCaseStatus(status, 'CANDIDATES_FOUND');
    expect(status).toBe('CANDIDATES_FOUND');
    status = transitionCaseStatus(status, 'VERIFYING');
    expect(status).toBe('VERIFYING');
    status = transitionCaseStatus(status, 'VERIFIED');
    expect(status).toBe('VERIFIED');
    status = transitionCaseStatus(status, 'HANDOVER');
    expect(status).toBe('HANDOVER');
    status = transitionCaseStatus(status, 'CLOSED');
    expect(status).toBe('CLOSED');
  });

  it('allows LOCKED, ESCALATED, and REJECTED exception branches', () => {
    expect(transitionCaseStatus('REPORTED', 'REJECTED')).toBe('REJECTED');
    expect(transitionCaseStatus('CANDIDATES_FOUND', 'REJECTED')).toBe('REJECTED');
    expect(transitionCaseStatus('VERIFYING', 'REJECTED')).toBe('REJECTED');
    expect(transitionCaseStatus('VERIFYING', 'LOCKED')).toBe('LOCKED');
    expect(transitionCaseStatus('VERIFYING', 'ESCALATED')).toBe('ESCALATED');
    expect(transitionCaseStatus('ESCALATED', 'CLOSED')).toBe('CLOSED');
  });

  it('throws on illegal, skipped, or terminal-state transitions', () => {
    expect(canTransition('REPORTED', 'VERIFIED')).toBe(false);
    expect(canTransition('CANDIDATES_FOUND', 'VERIFIED')).toBe(false);
    expect(canTransition('REJECTED', 'VERIFYING')).toBe(false);
    expect(() => transitionCaseStatus('CANDIDATES_FOUND', 'VERIFIED')).toThrow(/Illegal case state transition/);
    expect(() => transitionCaseStatus('CANDIDATES_FOUND', 'HANDOVER')).toThrow(/Illegal case state transition/);
    expect(() => transitionCaseStatus('LOCKED', 'VERIFIED')).toThrow(/Illegal case state transition/);
    expect(() => transitionCaseStatus('REJECTED', 'CANDIDATES_FOUND')).toThrow(/Illegal case state transition/);
    expect(() => transitionCaseStatus('CLOSED', 'VERIFYING')).toThrow(/Illegal case state transition/);
    expect(() => transitionCaseStatus('VERIFYING', 'VERIFYING')).toThrow(/Illegal case state transition/);
  });
});

describe('deterministic decide() thresholds & 3-attempt locking', () => {
  it('averages correct=1, partial=0.5, wrong=0 accurately', () => {
    expect(computeVerificationScore(['correct', 'correct', 'correct'])).toBe(1);
    expect(computeVerificationScore(['correct', 'correct', 'partial'])).toBeCloseTo(0.833, 3);
    expect(computeVerificationScore(['correct', 'correct', 'wrong'])).toBeCloseTo(0.667, 3);
    expect(computeVerificationScore(['correct', 'partial', 'wrong'])).toBe(0.5);
    expect(computeVerificationScore(['partial', 'wrong', 'wrong'])).toBeCloseTo(0.167, 3);
    expect(computeVerificationScore(['wrong', 'wrong', 'wrong'])).toBe(0);
  });

  it('returns VERIFIED when score >= 0.8 on any attempt', () => {
    const res = decide(['correct', 'correct', 'partial'], 1);
    expect(res.score).toBeGreaterThanOrEqual(0.8);
    expect(res.decision).toBe('VERIFIED');
  });

  it('returns RETRY when score < 0.8 on attempts 1 and 2', () => {
    const attempt1 = decide(['correct', 'wrong', 'wrong'], 1, MAX_VERIFICATION_ATTEMPTS);
    expect(attempt1.decision).toBe('RETRY');
    expect(attempt1.attemptsRemaining).toBe(2);

    const attempt2 = decide(['correct', 'partial', 'wrong'], 2, MAX_VERIFICATION_ATTEMPTS);
    expect(attempt2.decision).toBe('RETRY');
    expect(attempt2.attemptsRemaining).toBe(1);
  });

  it('returns LOCKED (< 0.5) and ESCALATED (0.5 - 0.79) on the 3rd attempt', () => {
    const locked = decide(['partial', 'wrong', 'wrong'], 3, MAX_VERIFICATION_ATTEMPTS);
    expect(locked.score).toBeLessThan(0.5);
    expect(locked.decision).toBe('LOCKED');
    expect(locked.attemptsRemaining).toBe(0);

    const escalatedLow = decide(['correct', 'partial', 'wrong'], 3, MAX_VERIFICATION_ATTEMPTS);
    expect(escalatedLow.score).toBe(0.5);
    expect(escalatedLow.decision).toBe('ESCALATED');

    const escalatedHigh = decide(['correct', 'correct', 'wrong'], 3, MAX_VERIFICATION_ATTEMPTS);
    expect(escalatedHigh.score).toBeCloseTo(0.667, 3);
    expect(escalatedHigh.decision).toBe('ESCALATED');
  });

  it('issues fresh questions on RETRY and blocks any 4th attempt', async () => {
    const foundReport = sampleReport('found');
    const generateQuestions = vi.fn().mockResolvedValue({
      offlineFallback: false,
      questions: [
        { id: 'q-fresh-1', difficulty: 'easy', prompt: 'Fresh easy question?' },
        { id: 'q-fresh-2', difficulty: 'medium', prompt: 'Fresh medium question?' },
        { id: 'q-fresh-3', difficulty: 'hard', prompt: 'Fresh hard question?' },
      ],
    });
    const gradeAnswers = vi.fn().mockResolvedValue({
      offlineFallback: false,
      summary: 'Answers did not match hidden details.',
      gradedAnswers: [
        { questionId: 'q1', difficulty: 'easy', claimantAnswer: 'no', grade: 'wrong', feedback: 'Mismatch' },
        { questionId: 'q2', difficulty: 'medium', claimantAnswer: 'no', grade: 'wrong', feedback: 'Mismatch' },
        { questionId: 'q3', difficulty: 'hard', claimantAnswer: 'no', grade: 'wrong', feedback: 'Mismatch' },
      ],
    });

    const mockClient: AgentApiClient = {
      analyzeIntake: vi.fn(),
      scoreMatches: vi.fn(),
      generateQuestions,
      gradeAnswers,
      planRecovery: vi.fn(),
      transcribeVoiceReport: vi.fn(),
      resetServerLimits: vi.fn(),
      clearCaches: vi.fn(),
    };

    let session: VerificationSession = {
      maxAttempts: 3,
      attempts: [],
      questions: [
        { id: 'q1', difficulty: 'easy', prompt: 'Initial easy question?' },
        { id: 'q2', difficulty: 'medium', prompt: 'Initial medium question?' },
        { id: 'q3', difficulty: 'hard', prompt: 'Initial hard question?' },
      ],
    };

    // Attempt 1 -> RETRY + fresh questions
    const res1 = await gradeAndDecideVerification('case-1', foundReport, session, ['a', 'b', 'c'], mockClient);
    expect(res1.decision).toBe('RETRY');
    expect(generateQuestions).toHaveBeenCalledTimes(1);
    expect(res1.session.questions[0].prompt).toBe('Fresh easy question?');
    session = res1.session;

    // Attempt 2 -> RETRY + fresh questions
    const res2 = await gradeAndDecideVerification('case-1', foundReport, session, ['a', 'b', 'c'], mockClient);
    expect(res2.decision).toBe('RETRY');
    expect(generateQuestions).toHaveBeenCalledTimes(2);
    session = res2.session;

    // Attempt 3 -> LOCKED (no fresh questions generated)
    const res3 = await gradeAndDecideVerification('case-1', foundReport, session, ['a', 'b', 'c'], mockClient);
    expect(res3.decision).toBe('LOCKED');
    expect(generateQuestions).toHaveBeenCalledTimes(2);
    session = res3.session;

    // Attempt 4 -> throws immediately
    await expect(
      gradeAndDecideVerification('case-1', foundReport, session, ['a', 'b', 'c'], mockClient),
    ).rejects.toThrow(/Verification is closed after 3 attempts/);
  });
});

describe('privacy boundary: no contact info before VERIFIED', () => {
  const lost = sampleReport('lost');
  const found = sampleReport('found');

  it('blocks contact visibility for every pre-VERIFIED and failed status', () => {
    expect(canRevealContactInfo('REPORTED')).toBe(false);
    expect(canRevealContactInfo('CANDIDATES_FOUND')).toBe(false);
    expect(canRevealContactInfo('VERIFYING')).toBe(false);
    expect(canRevealContactInfo('LOCKED')).toBe(false);
    expect(canRevealContactInfo('REJECTED')).toBe(false);
    expect(canRevealContactInfo('ESCALATED')).toBe(false);

    expect(canRevealContactInfo('VERIFIED')).toBe(true);
    expect(canRevealContactInfo('HANDOVER')).toBe(true);
    expect(canRevealContactInfo('CLOSED')).toBe(true);
  });

  it('redacts contact, strips hidden_details, and rounds coordinates in public report view', () => {
    const beforeView = toPublicReportView(found, 'VERIFYING');
    expect(beforeView.contact).toBeNull();
    expect(beforeView.location.lat).toBe(37.78);
    expect(beforeView.location.lng).toBe(-122.42);
    expect('hidden_details' in beforeView).toBe(false);
    expect(JSON.stringify(beforeView)).not.toContain('finder.private@example.com');
    expect(JSON.stringify(beforeView)).not.toContain('yellow dot sticker');

    const verifiedView = toPublicReportView(found, 'VERIFIED');
    expect(verifiedView.contact?.email).toBe('finder.private@example.com');
    expect(verifiedView.location.lat).toBe(37.78);
    expect(JSON.stringify(verifiedView)).not.toContain('yellow dot sticker');
  });

  it('never leaks finder email or phone in Notifier Agent output before VERIFIED', () => {
    const preEvents: Array<{ status: CaseStatus; kind: 'match_opened' | 'retry' | 'locked' | 'escalated' }> = [
      { status: 'CANDIDATES_FOUND', kind: 'match_opened' },
      { status: 'VERIFYING', kind: 'retry' },
      { status: 'LOCKED', kind: 'locked' },
      { status: 'ESCALATED', kind: 'escalated' },
    ];

    for (const item of preEvents) {
      const outcome = runNotifierAgent({
        caseId: 'case-1',
        caseNumber: 'SH-301',
        status: item.status,
        eventKind: item.kind,
        lostReport: lost,
        foundReport: found,
        scoreLabel: '60%',
      });
      const serialized = JSON.stringify(outcome.notifications);
      expect(serialized).not.toContain(found.contact.email);
      expect(serialized).not.toContain(found.contact.phone);
      expect(outcome.notifications.every((n) => n.includesContact === false)).toBe(true);
    }

    const verifiedOutcome = runNotifierAgent({
      caseId: 'case-1',
      caseNumber: 'SH-301',
      status: 'VERIFIED',
      eventKind: 'verified',
      lostReport: lost,
      foundReport: found,
      scoreLabel: '100%',
    });
    const ownerNotif = verifiedOutcome.notifications.find((n) => n.recipient === 'owner');
    expect(ownerNotif?.includesContact).toBe(true);
    expect(ownerNotif?.body).toContain(found.contact.email);
    expect(ownerNotif?.body).toContain(found.contact.phone);
  });
});
