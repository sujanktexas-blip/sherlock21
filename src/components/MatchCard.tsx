import { memo, useEffect, useState } from 'react';
import { CheckCircle2, Lock, MapPin, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { CaseStatus, DetectiveCase } from '../types/index.ts';
import { getMatchTier } from '../lib/filters.ts';
import { formatRoundedCoords } from '../lib/haversine.ts';
import { canRevealContactInfo, toPublicReportView } from '../lib/privacy.ts';
import { EvidenceImage } from './EvidenceImage.tsx';

interface MatchCardProps {
  dossier: DetectiveCase;
  reducedMotion: boolean;
  onVerifyClick: (caseId: string, triggerButton: HTMLButtonElement | null) => void;
  onCompareClick: (caseId: string) => void;
  onCloseCase: (caseId: string) => void;
}

const STATUS_META: Record<CaseStatus, { label: string; colorClass: string }> = {
  REPORTED: { label: 'Report Logged — Screening Candidates', colorClass: 'text-[var(--cyan)]' },
  CANDIDATES_FOUND: { label: 'Match Pinned — Verification Needed', colorClass: 'text-[var(--amber)]' },
  VERIFYING: { label: 'Ownership Verification In Progress', colorClass: 'text-[var(--cyan)]' },
  VERIFIED: { label: 'Ownership Verified', colorClass: 'text-[var(--emerald)]' },
  HANDOVER: { label: 'Verified — Public Handover Ready', colorClass: 'text-[var(--emerald)]' },
  CLOSED: { label: 'Closed — Item Returned', colorClass: 'text-[var(--emerald)]' },
  LOCKED: { label: 'Locked — Claim Protection Active', colorClass: 'text-[var(--red)]' },
  ESCALATED: { label: 'Escalated — Human Review Queued', colorClass: 'text-[var(--amber)]' },
  REJECTED: { label: 'Rejected — Below Match Threshold', colorClass: 'text-[var(--red)]' },
};

function ScoreRing({ score, reducedMotion }: { score: number; reducedMotion: boolean }) {
  const [displayScore, setDisplayScore] = useState(reducedMotion ? score : 0);

  useEffect(() => {
    if (reducedMotion) {
      setDisplayScore(score);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 850;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(score * eased));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [score, reducedMotion]);

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (displayScore / 100) * circumference;
  const strokeColor = score >= 85 ? 'var(--emerald)' : 'var(--amber)';

  return (
    <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
      <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgba(244, 241, 234, 0.14)"
          strokeWidth="4.5"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span
        aria-label={`Match score ${score} out of 100`}
        className="absolute font-mono text-sm font-semibold text-[var(--paper)] tabular-nums"
      >
        {displayScore}
      </span>
    </div>
  );
}

/**
 * Noir Evidence Match Card connecting LOST (amber) and FOUND (cyan) items with
 * an animated SVG red evidence thread, animated count-up score ring, privacy-safe
 * rounded coordinates, and verification / handover controls.
 */
export const MatchCard = memo(function MatchCard({
  dossier,
  reducedMotion,
  onVerifyClick,
  onCompareClick,
  onCloseCase,
}: MatchCardProps) {
  const lostView = toPublicReportView(dossier.lostReport, dossier.status);
  const foundView = toPublicReportView(dossier.foundReport, dossier.status);
  const statusInfo = STATUS_META[dossier.status];
  const isVerifiedState = canRevealContactInfo(dossier.status);
  const attemptsUsed = dossier.verification?.attempts.length ?? 0;

  return (
    <article className="match-card-item group noir-card-lift bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-lg p-5 sm:p-6 space-y-5">
      {/* Header Row: Case ID, State, Score Ring */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--ink-border)]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--paper-muted)]">
            <span className="font-semibold text-[var(--paper)]">
              Owner: {dossier.lostReport.contact.name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{foundView.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {dossier.match.distanceKm.toFixed(2)} km apart
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[var(--paper-muted)]/75 tabular-nums">
              {dossier.caseNumber}
            </span>
          </div>
          <p className={`text-sm font-semibold ${statusInfo.colorClass}`}>
            {statusInfo.label}
            <span className="ml-2 font-mono text-xs text-[var(--paper-muted)]">
              ({getMatchTier(dossier.match.score) === 'strong' ? 'Strong Match >= 85' : 'Possible Match 50–84'})
            </span>
          </p>
        </div>

        <div className="flex items-center gap-4">
          {isVerifiedState && (
            <span
              className={`font-mono text-xs font-bold tracking-wider px-2.5 py-1 border-2 border-[var(--emerald)] text-[var(--emerald)] rounded-xs ${
                reducedMotion ? '' : 'verified-stamp-animate'
              }`}
            >
              VERIFIED
            </span>
          )}
          <ScoreRing score={dossier.match.score} reducedMotion={reducedMotion} />
        </div>
      </div>

      {/* Connected Evidence Pins: LOST (Amber) <--- Red Thread ---> FOUND (Cyan) */}
      <div className="grid grid-cols-1 md:grid-cols-11 gap-4 items-center">
        {/* LOST Item */}
        <div className="md:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--amber)]">
              Lost by {dossier.lostReport.contact.name}
            </span>
            <span
              className="text-[var(--paper-muted)] truncate"
              title={`Approx. ${formatRoundedCoords(lostView.location.lat, lostView.location.lng)}`}
            >
              {lostView.location.name}
            </span>
          </div>
          <div className="flex gap-3 items-start">
            <div className="w-20 h-16 rounded-md overflow-hidden border border-[var(--ink-border)] shrink-0">
              <EvidenceImage
                src={lostView.photoUrl}
                alt={lostView.photoAlt}
                title={lostView.title}
                className="w-full h-full noir-thumb-zoom"
              />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-[var(--paper)] leading-snug">
                {lostView.title}
              </h3>
              <p className="mt-1 text-xs text-[var(--paper-muted)] line-clamp-2">
                {lostView.location.name}
              </p>
            </div>
          </div>
        </div>

        {/* Animated Red Thread Connector with traveling signal pulse */}
        <div className="md:col-span-1 flex items-center justify-center py-1" aria-hidden="true">
          <svg
            className="w-28 h-8 md:w-full md:h-10 overflow-visible"
            viewBox="0 0 120 40"
            fill="none"
          >
            <circle cx="8" cy="20" r="4.5" fill="var(--amber)" />
            <path
              id={`thread-path-${dossier.id}`}
              d="M 12 20 Q 60 32 108 20"
              stroke="var(--red)"
              strokeWidth="2.2"
              strokeLinecap="round"
              className="red-thread-draw"
            />
            {!reducedMotion && (
              <circle r="3.2" fill="var(--amber)" opacity="0.95">
                <animateMotion
                  dur="2.8s"
                  repeatCount="indefinite"
                  path="M 12 20 Q 60 32 108 20"
                />
              </circle>
            )}
            <circle cx="112" cy="20" r="4.5" fill="var(--cyan)" />
          </svg>
        </div>

        {/* FOUND Item */}
        <div className="md:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--cyan)]">
              {foundView.contact ? `Found by ${foundView.contact.name}` : 'Finder sealed until verified'}
            </span>
            <span
              className="text-[var(--paper-muted)] truncate"
              title={`Approx. ${formatRoundedCoords(foundView.location.lat, foundView.location.lng)}`}
            >
              {foundView.location.name}
            </span>
          </div>
          <div className="flex gap-3 items-start">
            <div className="w-20 h-16 rounded-md overflow-hidden border border-[var(--ink-border)] shrink-0">
              <EvidenceImage
                src={foundView.photoUrl}
                alt={foundView.photoAlt}
                title={foundView.title}
                className="w-full h-full noir-thumb-zoom"
              />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-[var(--paper)] leading-snug">
                {foundView.title}
              </h3>
              <p className="mt-1 text-xs text-[var(--paper-muted)] line-clamp-2">
                {foundView.location.name} · {foundView.hiddenDetailsCount} private photo clues sealed
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Matcher Reasons For & Against */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[var(--ink-border)] text-xs sm:text-sm">
        <div>
          <p className="font-semibold text-[var(--emerald)]">Reasons for match</p>
          <ul className="mt-1.5 space-y-1 text-[var(--paper-muted)] list-disc pl-4">
            {dossier.match.reasons_for.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </div>

        <div>
          <p className="font-semibold text-[var(--paper)]">Skeptical checks / gaps</p>
          {dossier.match.reasons_against.length === 0 ? (
            <p className="mt-1.5 text-[var(--paper-muted)]">No physical contradictions flagged.</p>
          ) : (
            <ul className="mt-1.5 space-y-1 text-[var(--paper-muted)] list-disc pl-4">
              {dossier.match.reasons_against.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* State-driven Footer Actions */}
      {(dossier.status === 'CANDIDATES_FOUND' || dossier.status === 'VERIFYING') && (
        <div className="pt-4 border-t border-[var(--ink-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--paper-muted)]">
            <Lock className="w-4 h-4 text-[var(--paper-muted)] shrink-0" aria-hidden="true" />
            <span>
              Finder contact hidden until verified · Attempts {attemptsUsed}/3
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onCompareClick(dossier.id)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs sm:text-sm font-medium rounded-md border border-[var(--cyan)]/45 bg-[var(--ink)] text-[var(--cyan)] hover:bg-[var(--cyan)]/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Forensic Compare</span>
            </button>

            <button
              type="button"
              onClick={(e) => onVerifyClick(dossier.id, e.currentTarget)}
              className="btn-amber-sheen min-h-[44px] px-5 py-2.5 text-sm font-semibold rounded-md bg-[var(--amber)] text-[var(--ink)] hover:bg-[var(--amber-hover)] cursor-pointer whitespace-nowrap"
            >
              {dossier.status === 'VERIFYING' ? 'Resume Verification' : 'Verify Ownership'}
            </button>
          </div>
        </div>
      )}

      {dossier.status !== 'CANDIDATES_FOUND' && dossier.status !== 'VERIFYING' && (
        <div className="pt-3 border-t border-[var(--ink-border)] flex justify-end">
          <button
            type="button"
            onClick={() => onCompareClick(dossier.id)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md border border-[var(--cyan)]/45 bg-[var(--ink)] text-[var(--cyan)] hover:bg-[var(--cyan)]/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Forensic Loupe</span>
          </button>
        </div>
      )}

      {(dossier.status === 'LOCKED' || dossier.status === 'ESCALATED') && (
        <div
          role="status"
          className="p-4 rounded-md bg-[var(--ink)] border border-[var(--red)]/40 text-sm text-[var(--paper-muted)] flex items-start gap-3"
        >
          <ShieldAlert className="w-5 h-5 text-[var(--red)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-[var(--paper)]">
              {dossier.status === 'LOCKED'
                ? 'Claim locked after 3 verification attempts'
                : 'Claim escalated for calm human review'}
            </p>
            <p className="leading-relaxed max-w-[65ch]">
              {dossier.status === 'LOCKED'
                ? 'Your answers did not match the sealed photo evidence within three attempts. To protect the rightful owner and finder privacy, finder contact remains hidden.'
                : 'Your answers partially matched the sealed photo evidence (50–79%). A human coordinator will review this case quietly; finder contact remains private in the meantime.'}
            </p>
          </div>
        </div>
      )}

      {isVerifiedState && (
        <div
          className={`p-4 sm:p-5 rounded-md bg-[var(--ink)] border border-[var(--emerald)]/45 space-y-4 ${
            reducedMotion ? '' : 'verified-unlock-reveal'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--emerald)]">
              <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>Finder Contact Unlocked &amp; Safe Public Handover</span>
            </div>
            {dossier.status === 'HANDOVER' && (
              <button
                type="button"
                onClick={() => onCloseCase(dossier.id)}
                className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-md bg-[var(--emerald)] text-[var(--ink)] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
              >
                Mark Case Closed
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            {foundView.contact && (
              <div className="space-y-1">
                <p className="text-xs text-[var(--paper-muted)]">Verified Finder Contact</p>
                <p className="font-semibold text-[var(--paper)]">{foundView.contact.name}</p>
                {foundView.contact.email && (
                  <p className="text-[var(--paper-muted)]">{foundView.contact.email}</p>
                )}
                {foundView.contact.phone && (
                  <p className="font-mono text-xs text-[var(--cyan)] tabular-nums">
                    {foundView.contact.phone}
                  </p>
                )}
              </div>
            )}

            {dossier.handover && (
              <div className="space-y-1">
                <p className="text-xs text-[var(--paper-muted)]">Recovery Agent Handover Venue</p>
                <p className="font-semibold text-[var(--paper)] flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 text-[var(--amber)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{dossier.handover.placeName}</span>
                </p>
                <p className="text-xs text-[var(--paper-muted)]">{dossier.handover.areaHint}</p>
                <p className="text-xs font-medium text-[var(--amber)]">
                  {dossier.handover.daytimeWindow}
                </p>
                {dossier.handover.confirmedAt && (
                  <p className="text-xs text-[var(--emerald)] inline-flex items-center gap-1 pt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Handover confirmed &amp; case closed
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
});
