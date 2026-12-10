import { useEffect, useRef, useState } from 'react';
import { Link2, Lock, Search, ShieldCheck, Unlink2, X } from 'lucide-react';
import { formatRoundedCoords } from '../lib/haversine.ts';
import { canRevealContactInfo, toPublicReportView } from '../lib/privacy.ts';
import type { DetectiveCase } from '../types/index.ts';
import { EvidenceLoupe, type LoupeCoord } from './EvidenceLoupe.tsx';

interface ForensicCompareModalProps {
  dossier: DetectiveCase | null;
  reducedMotion: boolean;
  onClose: () => void;
  onLaunchVerify: (caseId: string, trigger: HTMLButtonElement | null) => void;
}

const ZOOM_OPTIONS = [2.0, 2.5, 3.2] as const;

/**
 * Accessible side-by-side Forensic Evidence Compare dialog:
 * - Synchronized or independent Detective Magnifying Loupes on Lost vs. Found photos
 * - Structured attribute comparison + Matcher Agent reasoning
 * - Strictly keeps hidden_details redacted until ownership verification passes
 */
export function ForensicCompareModal({
  dossier,
  reducedMotion,
  onClose,
  onLaunchVerify,
}: ForensicCompareModalProps) {
  const [syncLoupes, setSyncLoupes] = useState(true);
  const [zoom, setZoom] = useState<number>(2.5);
  const [sharedCoord, setSharedCoord] = useState<LoupeCoord>({ xPct: 50, yPct: 50, active: false });
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!dossier) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const getFocusable = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = getFocusable();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      prevActive?.focus();
    };
  }, [dossier, onClose]);

  if (!dossier) return null;

  const lostView = toPublicReportView(dossier.lostReport, dossier.status);
  const foundView = toPublicReportView(dossier.foundReport, dossier.status);
  const isVerified = canRevealContactInfo(dossier.status);
  const canVerify = dossier.status === 'CANDIDATES_FOUND' || dossier.status === 'VERIFYING';

  const handleSyncChange = (coord: LoupeCoord) => {
    if (syncLoupes) {
      setSharedCoord(coord);
    }
  };

  return (
    <div
      role="presentation"
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#03100e]/80 backdrop-blur-xs ${
        reducedMotion ? '' : 'modal-backdrop-enter'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="forensic-compare-title"
        className={`relative w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-lg bg-[var(--ink-surface)] border border-[var(--ink-border)] shadow-2xl ${
          reducedMotion ? '' : 'modal-panel-enter'
        }`}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-[var(--ink-surface)]/95 backdrop-blur-xs border-b border-[var(--ink-border)]">
          <div>
            <p className="text-xs font-mono text-[var(--cyan)] flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>FORENSIC COMPARE · {dossier.caseNumber} · MATCH {dossier.match.score}/100</span>
            </p>
            <h2
              id="forensic-compare-title"
              className="mt-0.5 font-display text-xl sm:text-2xl font-semibold text-[var(--paper)]"
            >
              Side-by-Side Evidence Loupe
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Zoom Selector */}
            <div
              role="group"
              aria-label="Magnifier zoom level"
              className="inline-flex items-center rounded-md bg-[var(--ink)] border border-[var(--ink-border)] p-0.5 text-xs font-mono"
            >
              {ZOOM_OPTIONS.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  aria-pressed={zoom === z}
                  className={`min-h-[30px] px-2 py-1 rounded-xs cursor-pointer ${
                    zoom === z
                      ? 'bg-[var(--amber)] text-[var(--ink)] font-semibold'
                      : 'text-[var(--paper-muted)] hover:text-[var(--paper)]'
                  }`}
                >
                  {z.toFixed(1)}x
                </button>
              ))}
            </div>

            {/* Sync Loupes Toggle */}
            <button
              type="button"
              onClick={() => {
                setSyncLoupes((prev) => !prev);
                setSharedCoord((prev) => ({ ...prev, active: false }));
              }}
              aria-pressed={syncLoupes}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                syncLoupes
                  ? 'border-[var(--cyan)]/60 bg-[var(--cyan)]/10 text-[var(--cyan)]'
                  : 'border-[var(--ink-border)] bg-[var(--ink)] text-[var(--paper-muted)] hover:text-[var(--paper)]'
              }`}
            >
              {syncLoupes ? (
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Unlink2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{syncLoupes ? 'Loupes Synced' : 'Independent Loupes'}</span>
            </button>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close forensic compare view"
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md border border-[var(--ink-border)] text-[var(--paper-muted)] hover:text-[var(--paper)] hover:border-[var(--paper)]/40 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-6">
          {/* Side-by-side Magnifying Loupes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* LOST Column */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--amber)]">
                  LOST REPORT · {dossier.lostReport.contact.name}
                </span>
                <span className="font-mono text-[var(--paper-muted)]">
                  {formatRoundedCoords(lostView.location.lat, lostView.location.lng)}
                </span>
              </div>

              <EvidenceLoupe
                src={lostView.photoUrl}
                alt={lostView.photoAlt}
                accent="amber"
                zoom={zoom}
                reducedMotion={reducedMotion}
                syncCoord={syncLoupes ? sharedCoord : null}
                onCoordChange={handleSyncChange}
              />

              <div className="p-3.5 rounded-md bg-[var(--ink)] border border-[var(--ink-border)] space-y-1.5 text-xs">
                <p className="font-display text-sm font-semibold text-[var(--paper)]">
                  {lostView.title}
                </p>
                <p className="text-[var(--paper-muted)] leading-relaxed">{lostView.description}</p>
                <p className="font-mono text-[11px] text-[var(--paper-muted)] pt-1">
                  Area: {lostView.location.name} · Brand: {lostView.brand ?? 'Unspecified'} · Color:{' '}
                  {lostView.color ?? 'Unspecified'}
                </p>
              </div>
            </div>

            {/* FOUND Column */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--cyan)]">
                  FOUND EVIDENCE · {foundView.contact ? foundView.contact.name : 'Finder Sealed'}
                </span>
                <span className="font-mono text-[var(--paper-muted)]">
                  {formatRoundedCoords(foundView.location.lat, foundView.location.lng)}
                </span>
              </div>

              <EvidenceLoupe
                src={foundView.photoUrl}
                alt={foundView.photoAlt}
                accent="cyan"
                zoom={zoom}
                reducedMotion={reducedMotion}
                syncCoord={syncLoupes ? sharedCoord : null}
                onCoordChange={handleSyncChange}
                sealedWatermark={
                  isVerified
                    ? 'VERIFIED EVIDENCE'
                    : `${foundView.hiddenDetailsCount} CLUES SEALED`
                }
              />

              <div className="p-3.5 rounded-md bg-[var(--ink)] border border-[var(--ink-border)] space-y-1.5 text-xs">
                <p className="font-display text-sm font-semibold text-[var(--paper)]">
                  {foundView.title}
                </p>
                <p className="text-[var(--paper-muted)] leading-relaxed">{foundView.description}</p>
                <p className="font-mono text-[11px] text-[var(--paper-muted)] pt-1">
                  Area: {foundView.location.name} · Brand: {foundView.brand ?? 'Unspecified'} · Color:{' '}
                  {foundView.color ?? 'Unspecified'}
                </p>
              </div>
            </div>
          </div>

          {/* Forensic Trait Matrix & Privacy Seal */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[var(--ink-border)] text-xs sm:text-sm">
            <div className="p-4 rounded-md bg-[var(--ink)] border border-[var(--ink-border)] space-y-2">
              <p className="font-semibold text-[var(--emerald)]">Matcher Forensic Signals</p>
              <ul className="list-disc pl-4 space-y-1 text-[var(--paper-muted)]">
                {dossier.match.reasons_for.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              {dossier.match.reasons_against.length > 0 && (
                <div className="pt-2 border-t border-[var(--ink-border)]">
                  <p className="font-semibold text-[var(--paper)] text-xs">Skeptical Notes</p>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5 text-xs text-[var(--paper-muted)]">
                    {dossier.match.reasons_against.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="p-4 rounded-md bg-[var(--ink)] border border-[var(--ink-border)] space-y-3">
              {isVerified ? (
                <>
                  <p className="font-semibold text-[var(--emerald)] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Ownership Verified — Sealed Clues Confirmed</span>
                  </p>
                  <p className="text-xs text-[var(--paper-muted)] leading-relaxed">
                    Blind ownership verification passed. The previously sealed intake clues on file
                    are now unsealed for safe handover confirmation:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--paper)]">
                    {(dossier.foundReport.intake?.hidden_details ?? []).map((clue, i) => (
                      <li key={i}>{clue}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[var(--amber)] inline-flex items-center gap-1.5">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>Private Photo Clues Remain Sealed</span>
                  </p>
                  <p className="text-xs text-[var(--paper-muted)] leading-relaxed">
                    To protect true ownership, Intake Agent extracted{' '}
                    <strong className="text-[var(--paper)]">
                      {foundView.hiddenDetailsCount} private photo clues
                    </strong>{' '}
                    that remain redacted from public inspection until the claimant passes blind
                    verification (&ge; 80%).
                  </p>
                  {canVerify && (
                    <button
                      type="button"
                      onClick={(e) => {
                        const btn = e.currentTarget;
                        onClose();
                        onLaunchVerify(dossier.id, btn);
                      }}
                      className="btn-amber-sheen min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-md bg-[var(--amber)] text-[var(--ink)] hover:bg-[var(--amber-hover)] cursor-pointer"
                    >
                      Verify Ownership Now
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
