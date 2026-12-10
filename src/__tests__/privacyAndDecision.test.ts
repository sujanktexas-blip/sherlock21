import { describe, expect, it } from 'vitest';
import type { CaseStatus, ItemReport } from '../types/index.ts';
import { canRevealContactInfo, toPublicReportView } from '../lib/privacy.ts';
import {
  LOCKED_THRESHOLD,
  MAX_VERIFICATION_ATTEMPTS,
  VERIFIED_THRESHOLD,
  computeVerificationScore,
  decide,
} from '../lib/decision.ts';

function hyderabadReport(): ItemReport {
  return {
    id: 'rep-hyd-privacy',
    kind: 'found',
    status: 'open',
    title: 'Silver wireless earbuds',
    description: 'Compact silver earbuds case found near Jubilee Hills Checkpost.',
    occurredAt: '2026-05-02T10:00:00.000Z',
    location: {
      name: 'Jubilee Hills Checkpost Metro',
      lat: 17.428612,
      lng: 78.412894,
    },
    photoUrl: '/assets/earbuds.jpg',
    photoAlt: 'Silver earbuds',
    contact: {
      name: 'Divya Sharma',
      email: 'divya.private@example.com',
      phone: '+91 98480 99887',
    },
    intake: {
      category: 'headphones',
      brand: 'Sony',
      color: 'silver',
      public_details: ['matte silver charging case'],
      hidden_details: ['blue vinyl star sticker inside lid', 'engraved 42 on left bud'],
    },
    createdAt: '2026-05-02T10:05:00.000Z',
  };
}

describe('privacy redaction across all 9 CaseStatus values', () => {
  const hiddenStatuses: CaseStatus[] = [
    'REPORTED',
    'CANDIDATES_FOUND',
    'VERIFYING',
    'LOCKED',
    'REJECTED',
    'ESCALATED',
  ];
  const revealedStatuses: CaseStatus[] = ['VERIFIED', 'HANDOVER', 'CLOSED'];

  it('strictly withholds contact for all 6 non-verified statuses and null status', () => {
    const report = hyderabadReport();
    expect(toPublicReportView(report, null).contact).toBeNull();

    for (const status of hiddenStatuses) {
      expect(canRevealContactInfo(status)).toBe(false);
      const view = toPublicReportView(report, status);
      expect(view.contact).toBeNull();
      expect(view.location.lat).toBe(17.43);
      expect(view.location.lng).toBe(78.41);
      expect(view.hiddenDetailsCount).toBe(2);
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain('divya.private@example.com');
      expect(serialized).not.toContain('blue vinyl star sticker');
    }
  });

  it('reveals contact copy on VERIFIED, HANDOVER, and CLOSED while still hiding hidden_details', () => {
    const report = hyderabadReport();
    for (const status of revealedStatuses) {
      expect(canRevealContactInfo(status)).toBe(true);
      const view = toPublicReportView(report, status);
      expect(view.contact).toEqual(report.contact);
      expect(view.contact).not.toBe(report.contact); // defensive shallow clone
      expect(JSON.stringify(view)).not.toContain('blue vinyl star sticker');
    }
  });
});

describe('deterministic decision engine boundary conditions', () => {
  it('handles empty grade list cleanly with score 0', () => {
    expect(computeVerificationScore([])).toBe(0);
    const result = decide([], 1);
    expect(result.score).toBe(0);
    expect(result.decision).toBe('RETRY');
  });

  it('clamps non-positive attempt numbers safely to 1', () => {
    const result = decide(['wrong', 'wrong', 'wrong'], 0);
    expect(result.attemptsUsed).toBe(1);
    expect(result.attemptsRemaining).toBe(MAX_VERIFICATION_ATTEMPTS - 1);
    expect(result.decision).toBe('RETRY');
  });

  it('honors exact threshold constants (0.8 VERIFIED, 0.5 ESCALATED vs LOCKED)', () => {
    expect(VERIFIED_THRESHOLD).toBe(0.8);
    expect(LOCKED_THRESHOLD).toBe(0.5);

    // 4/5 = exactly 0.8 -> VERIFIED on final attempt
    const exactPass = decide(['correct', 'correct', 'correct', 'correct', 'wrong'], 3);
    expect(exactPass.score).toBe(0.8);
    expect(exactPass.decision).toBe('VERIFIED');

    // 2/4 = exactly 0.5 -> ESCALATED on final attempt
    const exactEscalate = decide(['correct', 'correct', 'wrong', 'wrong'], 3);
    expect(exactEscalate.score).toBe(0.5);
    expect(exactEscalate.decision).toBe('ESCALATED');

    // 1.5/4 = 0.375 (< 0.5) -> LOCKED on final attempt
    const belowHalf = decide(['correct', 'partial', 'wrong', 'wrong'], 3);
    expect(belowHalf.score).toBe(0.375);
    expect(belowHalf.decision).toBe('LOCKED');
  });
});
