import { useEffect, useRef, useState } from 'react';
import { MapPin, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { DetectiveCase } from '../types/index.ts';
import { canRevealContactInfo, toPublicReportView } from '../lib/privacy.ts';
import { TEXT_LIMITS, validateVerificationAnswers } from '../lib/validation.ts';

interface VerificationModalProps {
  dossier: DetectiveCase | null;
  busy: boolean;
  feedbackMessage: string | null;
  errorMessage: string | null;
  reducedMotion: boolean;
  onClose: () => void;
  onSubmitAnswers: (caseId: string, answers: string[]) => Promise<void>;
  onMarkClosed: (caseId: string) => void;
}

const DIFFICULTY_LABELS: Record<'easy' | 'medium' | 'hard', string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

/**
 * Accessible ownership verification modal:
 * - role="dialog" + aria-modal="true"
 * - Full keyboard focus trap (Tab / Shift+Tab stays inside dialog)
 * - Escape key closes and restores focus to the opener button
 * - Shows 3 blind questions (easy, medium, hard), attempts (x/3), and animated VERIFIED stamp on success
 */
export function VerificationModal({
  dossier,
  busy,
  feedbackMessage,
  errorMessage,
  reducedMotion,
  onClose,
  onSubmitAnswers,
  onMarkClosed,
}: VerificationModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [answers, setAnswers] = useState<string[]>(['', '', '']);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [shaking, setShaking] = useState(false);

  const questionsKey = dossier?.verification?.questions.map((q) => q.id).join('|') ?? '';
  const attemptsCount = dossier?.verification?.attempts.length ?? 0;

  // Clear inputs whenever a fresh question set arrives (e.g. on RETRY)
  useEffect(() => {
    setAnswers(['', '', '']);
    setFieldErrors({});
  }, [dossier?.id, questionsKey]);

  // Trigger a subtle horizontal shake when an attempt results in RETRY or LOCKED
  useEffect(() => {
    if (reducedMotion || attemptsCount === 0) return;
    const latest = dossier?.verification?.attempts[attemptsCount - 1];
    if (latest && (latest.decision === 'RETRY' || latest.decision === 'LOCKED')) {
      setShaking(true);
      const timer = window.setTimeout(() => setShaking(false), 420);
      return () => window.clearTimeout(timer);
    }
  }, [attemptsCount, dossier?.verification?.attempts, reducedMotion]);

  // Trap focus inside modal and support Escape key close
  useEffect(() => {
    if (!dossier) return;
    const dialogEl = dialogRef.current;
    if (!dialogEl) return;

    const getFocusable = () =>
      Array.from(
        dialogEl.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

    const initialFocus = getFocusable()[0];
    initialFocus?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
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

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dossier, onClose]);

  if (!dossier) {
    return null;
  }

  const session = dossier.verification;
  const attemptsUsed = session?.attempts.length ?? 0;
  const maxAttempts = session?.maxAttempts ?? 3;
  const latestAttempt = session?.attempts[session.attempts.length - 1] ?? null;
  const isVerified = canRevealContactInfo(dossier.status);
  const isEndedBad = dossier.status === 'LOCKED' || dossier.status === 'ESCALATED';
  const foundView = toPublicReportView(dossier.foundReport, dossier.status);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const check = validateVerificationAnswers(answers);
    if (!check.valid) {
      setFieldErrors(check.errors);
      return;
    }
    setFieldErrors({});
    await onSubmitAnswers(dossier.id, answers);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#03100e]/80 backdrop-blur-xs ${
        reducedMotion ? '' : 'modal-backdrop-enter'
      }`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="verify-modal-title"
        className={`w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-lg p-6 sm:p-7 space-y-5 shadow-2xl ${
          reducedMotion
            ? ''
            : shaking
              ? 'attempt-shake'
              : 'modal-panel-enter'
        }`}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--ink-border)]">
          <div>
            <p className="text-xs text-[var(--cyan)]">
              <span className="font-semibold">Owner: {dossier.lostReport.contact.name}</span>
              {' · '}
              <span className="font-mono tabular-nums">
                Attempts {attemptsUsed}/{maxAttempts}
              </span>
            </p>
            <h2
              id="verify-modal-title"
              className="mt-1 font-display text-2xl font-semibold text-[var(--paper)]"
            >
              Blind Ownership Verification
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close verification modal"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-md border border-[var(--ink-border)] text-[var(--paper-muted)] hover:text-[var(--paper)] cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Live Status & Error Banner */}
        <div aria-live="polite" className="space-y-3">
          {errorMessage && (
            <div role="alert" className="p-3.5 rounded-md bg-[var(--red)]/15 border border-[var(--red)]/50 text-sm text-[var(--paper)]">
              {errorMessage}
            </div>
          )}

          {feedbackMessage && !isVerified && !isEndedBad && (
            <div className="p-3.5 rounded-md bg-[var(--amber)]/10 border border-[var(--amber)]/40 text-sm text-[var(--paper)]">
              {feedbackMessage}
            </div>
          )}
        </div>

        {/* VERIFIED Stamp + Handover & Finder Contact Reveal */}
        {isVerified && (
          <div className={`space-y-5 ${reducedMotion ? '' : 'verified-unlock-reveal'}`}>
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-md bg-[var(--emerald)]/10 border border-[var(--emerald)]/40">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-6 h-6 text-[var(--emerald)] shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[var(--paper)]">Ownership Confirmed</p>
                  <p className="text-xs text-[var(--paper-muted)]">
                    Decision score{' '}
                    <span className="font-mono text-[var(--emerald)] tabular-nums">
                      {latestAttempt ? `${Math.round(latestAttempt.score * 100)}%` : 'Verified'}
                    </span>{' '}
                    — finder contact and safe handover unlocked.
                  </p>
                </div>
              </div>

              <span
                className={`font-mono text-sm font-bold tracking-widest px-3 py-1.5 border-2 border-[var(--emerald)] text-[var(--emerald)] rounded-xs ${
                  reducedMotion ? '' : 'verified-stamp-animate'
                }`}
              >
                VERIFIED
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-sm">
              {foundView.contact && (
                <div className="space-y-1">
                  <p className="text-xs text-[var(--paper-muted)]">Finder Contact</p>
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
                  <p className="text-xs text-[var(--paper-muted)]">Suggested Public Handover</p>
                  <p className="font-semibold text-[var(--paper)] flex items-start gap-1.5">
                    <MapPin className="w-4 h-4 text-[var(--amber)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{dossier.handover.placeName}</span>
                  </p>
                  <p className="text-xs text-[var(--paper-muted)]">{dossier.handover.areaHint}</p>
                  <p className="text-xs font-medium text-[var(--amber)]">
                    {dossier.handover.daytimeWindow}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              {dossier.status === 'HANDOVER' && (
                <button
                  type="button"
                  onClick={() => {
                    onMarkClosed(dossier.id);
                    onClose();
                  }}
                  className="min-h-[42px] px-5 py-2 text-sm font-semibold rounded-md bg-[var(--emerald)] text-[var(--ink)] hover:opacity-90 cursor-pointer"
                >
                  Confirm Handover &amp; Close Case
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-md border border-[var(--ink-border)] text-[var(--paper)] hover:border-[var(--paper)] cursor-pointer"
              >
                Return to Board
              </button>
            </div>
          </div>
        )}

        {/* LOCKED / ESCALATED Calm Explanation */}
        {isEndedBad && (
          <div className="space-y-4">
            <div className="p-4 rounded-md bg-[var(--ink)] border border-[var(--red)]/40 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-[var(--red)] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1.5 text-sm">
                <p className="font-semibold text-[var(--paper)]">
                  {dossier.status === 'LOCKED'
                    ? 'Verification locked (3/3 attempts used)'
                    : 'Verification escalated for calm human review (3/3 attempts used)'}
                </p>
                <p className="text-[var(--paper-muted)] leading-relaxed">
                  {dossier.status === 'LOCKED'
                    ? 'The final attempt scored below 50%. To keep the found item secure, this claim is locked and finder contact details were never disclosed.'
                    : 'Your final attempt showed a partial match (50–79%). A reviewer will follow up calmly while keeping finder contact protected.'}
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 py-2 text-sm font-medium rounded-md border border-[var(--ink-border)] text-[var(--paper)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Active 3-Question Blind Quiz */}
        {!isVerified && !isEndedBad && (
          <>
            {!session ? (
              <p className="text-sm text-[var(--cyan)] py-6">
                Verifier Agent is drafting 3 blind questions from private photo details...
              </p>
            ) : (
              <form onSubmit={handleSubmit} noValidate aria-busy={busy} className="space-y-4">
                <p className="text-sm text-[var(--paper-muted)] max-w-[62ch]">
                  Answer concisely (under 10 words each) from memory. Answers are graded by meaning
                  (e.g., &ldquo;navy&rdquo; equals &ldquo;dark blue&rdquo;), and plain TypeScript
                  requires &ge; 80% to unlock contact details.
                </p>

                {session.questions.map((question, idx) => {
                  const fieldId = `modal-q-${idx}`;
                  const err = fieldErrors[`q${idx}`];
                  return (
                    <div
                      key={question.id}
                      className={`space-y-1.5 ${reducedMotion ? '' : 'question-stagger-in'}`}
                      style={reducedMotion ? undefined : { animationDelay: `${idx * 75}ms` }}
                    >
                      <label htmlFor={fieldId} className="block text-sm font-medium text-[var(--paper)]">
                        <span className="font-mono text-xs text-[var(--cyan)] mr-2">
                          Q{idx + 1} · {DIFFICULTY_LABELS[question.difficulty]}
                        </span>
                        {question.prompt}
                      </label>
                      <input
                        id={fieldId}
                        type="text"
                        value={answers[idx] ?? ''}
                        maxLength={TEXT_LIMITS.verificationAnswerMax}
                        onChange={(e) => {
                          const next = [...answers];
                          next[idx] = e.target.value;
                          setAnswers(next);
                          if (fieldErrors[`q${idx}`]) {
                            setFieldErrors((prev) => {
                              const copy = { ...prev };
                              delete copy[`q${idx}`];
                              return copy;
                            });
                          }
                        }}
                        aria-invalid={Boolean(err)}
                        aria-describedby={err ? `${fieldId}-err` : undefined}
                        placeholder="Short factual answer (under 10 words)..."
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-md bg-[var(--ink)] border border-[var(--ink-border)] text-[var(--paper)] placeholder:text-[var(--paper-muted)]/80"
                      />
                      {err && (
                        <p id={`${fieldId}-err`} className="text-xs text-[var(--red)]">
                          {err}
                        </p>
                      )}
                    </div>
                  );
                })}

                {latestAttempt && (
                  <div className="p-3.5 rounded-md bg-[var(--ink)] border border-[var(--ink-border)] space-y-2 text-xs">
                    <p className="font-semibold text-[var(--paper)]">
                      Previous attempt {latestAttempt.attemptNumber} breakdown (
                      <span className="font-mono tabular-nums">
                        {Math.round(latestAttempt.score * 100)}%
                      </span>
                      ):
                    </p>
                    <ul className="space-y-1 text-[var(--paper-muted)]">
                      {latestAttempt.answers.map((ans, idx) => (
                        <li key={ans.questionId} className="flex items-baseline justify-between gap-2">
                          <span>
                            Q{idx + 1}: &ldquo;{ans.claimantAnswer}&rdquo; — {ans.feedback}
                          </span>
                          <span
                            className={`font-mono font-semibold uppercase shrink-0 ${
                              ans.grade === 'correct'
                                ? 'text-[var(--emerald)]'
                                : ans.grade === 'partial'
                                  ? 'text-[var(--amber)]'
                                  : 'text-[var(--red)]'
                            }`}
                          >
                            {ans.grade}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--ink-border)]">
                  <span className="font-mono text-xs text-[var(--paper-muted)] tabular-nums">
                    Attempt {attemptsUsed + 1} of {maxAttempts}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-md border border-[var(--ink-border)] text-[var(--paper-muted)] hover:text-[var(--paper)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn-amber-sheen min-h-[44px] px-5 py-2.5 text-sm font-semibold rounded-md bg-[var(--amber)] text-[var(--ink)] hover:bg-[var(--amber-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {busy ? 'Grading Answers...' : 'Submit Answers'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
