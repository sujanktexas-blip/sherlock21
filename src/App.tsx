import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { AccountBar } from './components/AccountBar.tsx';
import { AgentTimeline } from './components/AgentTimeline.tsx';
import { FoundLedger } from './components/FoundLedger.tsx';
import { Header } from './components/Header.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { HowItWorksSection } from './components/HowItWorksSection.tsx';
import { MatchCard } from './components/MatchCard.tsx';
import { NotificationsPanel } from './components/NotificationsPanel.tsx';
import { PipelineStrip } from './components/PipelineStrip.tsx';
import { ReportForm } from './components/ReportForm.tsx';
import { useReducedMotion } from './hooks/useReducedMotion.ts';
import { useSherlockBoard } from './hooks/useSherlockBoard.ts';
import { createSampleLostForFoundItem } from './lib/seedData.ts';
import type { ReportFormInput } from './types/index.ts';

// Lazy-load heavy map and modal bundles to optimize initial page load & code splitting
const EvidenceMap = lazy(() =>
  import('./components/EvidenceMap.tsx').then((m) => ({ default: m.EvidenceMap })),
);
const VerificationModal = lazy(() =>
  import('./components/VerificationModal.tsx').then((m) => ({ default: m.VerificationModal })),
);
const ForensicCompareModal = lazy(() =>
  import('./components/ForensicCompareModal.tsx').then((m) => ({
    default: m.ForensicCompareModal,
  })),
);

export default function App() {
  const reducedMotion = useReducedMotion();
  const board = useSherlockBoard();
  const matchesRef = useRef<HTMLDivElement | null>(null);
  const boardSectionRef = useRef<HTMLElement | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [compareCaseId, setCompareCaseId] = useState<string | null>(null);
  const [gmpQuotaError, setGmpQuotaError] = useState(false);
  const [draftPreset, setDraftPreset] = useState<{
    nonce: number;
    input: ReportFormInput;
    note: string;
  } | null>(null);

  // Two-tier Google Maps Platform quota error listener (Case A GHP key defense)
  useEffect(() => {
    const onQuotaError = () => setGmpQuotaError(true);
    window.addEventListener('gmp-quota-error', onQuotaError);
    return () => window.removeEventListener('gmp-quota-error', onQuotaError);
  }, []);

  // Scroll-triggered entrance for the Detective Board panels (skipped under reduced-motion)
  useEffect(() => {
    if (reducedMotion || !boardSectionRef.current) return;
    let revertFn: (() => void) | null = null;
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        gsap.registerPlugin(ScrollTrigger);
        if (!boardSectionRef.current) return;
        const ctx = gsap.context(() => {
          gsap.fromTo(
            '.board-reveal',
            { y: 24, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.62,
              stagger: 0.1,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: boardSectionRef.current,
                start: 'top 82%',
                once: true,
              },
            },
          );
        }, boardSectionRef);
        revertFn = () => ctx.revert();
      })
      .catch(() => {});
    return () => revertFn?.();
  }, [reducedMotion]);

  // Stagger in newly pinned match cards via GSAP (skipped under reduced-motion)
  useEffect(() => {
    if (reducedMotion || !matchesRef.current || board.cases.length === 0) return;
    let ctx: { revert: () => void } | null = null;
    import('gsap')
      .then(({ gsap }) => {
        if (!matchesRef.current) return;
        const cards = matchesRef.current.querySelectorAll('.match-card-item');
        ctx = gsap.context(() => {
          gsap.fromTo(
            cards,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.48, stagger: 0.1, ease: 'power2.out' },
          );
        }, matchesRef);
      })
      .catch(() => {});
    return () => ctx?.revert();
  }, [board.cases.length, reducedMotion]);

  const compareCase = useMemo(
    () => board.cases.find((c) => c.id === compareCaseId) ?? null,
    [board.cases, compareCaseId],
  );

  const handleOpenVerify = useCallback(
    (caseId: string, triggerBtn: HTMLButtonElement | null) => {
      lastTriggerRef.current = triggerBtn;
      void board.openVerificationModal(caseId);
    },
    [board],
  );

  const handleCloseVerify = useCallback(() => {
    board.closeVerificationModal();
    window.setTimeout(() => {
      lastTriggerRef.current?.focus();
    }, 0);
  }, [board]);

  const handleTryFoundItem = useCallback(
    (foundItemId: string) => {
      const sample = createSampleLostForFoundItem(foundItemId);
      if (!sample) return;
      setDraftPreset({
        nonce: Date.now(),
        input: sample,
        note: 'Pre-filled matching lost report — edit the owner name if you like, then click Submit Report.',
      });
      document
        .getElementById('report-form')
        ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    },
    [reducedMotion],
  );

  const isBusy = board.activeStage !== 'idle';

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[var(--ink)] text-[var(--paper)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Dismissible sticky Google Maps quota warning banner (shown only if a Maps quota/auth error fires) */}
      {gmpQuotaError && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-[var(--ink-surface)] border-b border-[var(--amber)]/45 px-4 py-2.5 text-xs sm:text-sm text-[var(--paper)] shadow-xs"
        >
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[var(--amber)] shrink-0" aria-hidden="true" />
              <p>
                Google Maps API key quota or authorization limit reached. Manage your Maps API
                project in{' '}
                <a
                  href="https://console.cloud.google.com/google/maps-apis/overview"
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-[var(--amber)] hover:text-[var(--amber-hover)]"
                >
                  Google Cloud Console
                </a>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGmpQuotaError(false)}
              aria-label="Dismiss Google Maps notice"
              className="p-1 text-[var(--paper-muted)] hover:text-[var(--paper)] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <Header unreadNotifications={board.unreadNotifications} reducedMotion={reducedMotion} />

      <main id="main-content" tabIndex={-1} className="flex-1">
        {/* 1. Cinematic Three.js Noir Evidence Hero */}
        <HeroSection
          reducedMotion={reducedMotion}
          foundCount={board.foundItems.length}
          caseCount={board.cases.length}
        />

        {/* 2. GSAP ScrollTrigger 5-Agent Sequence */}
        <HowItWorksSection reducedMotion={reducedMotion} />

        {/* 3. Live Detective Board */}
        <section
          id="detective-board"
          ref={boardSectionRef}
          tabIndex={-1}
          aria-labelledby="board-heading"
          className="py-16 sm:py-24 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12"
        >
          <div className="board-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-[64ch]">
              <p className="text-sm font-medium text-[var(--amber)]">Live investigation workspace</p>
              <h2
                id="board-heading"
                className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[var(--paper)]"
              >
                Detective Evidence Board
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[var(--paper-muted)] leading-relaxed">
                File a report by photo or voice, explore Hyderabad pins on the Evidence Map, inspect
                clues with the Forensic Loupe, or sign in with Google to persist your cases in the
                cloud.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
              <AccountBar
                user={board.user}
                authReady={board.authReady}
                syncing={board.syncing}
                authError={board.authError}
                onSignIn={board.signIn}
                onSignOut={board.signOut}
              />

              <button
                type="button"
                onClick={board.resetDemoBoard}
                disabled={board.resetting || isBusy}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium rounded-md border border-[var(--ink-border)] text-[var(--paper-muted)] hover:text-[var(--paper)] hover:border-[var(--paper)]/40 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                {board.resetting ? 'Resetting...' : 'Reset Board'}
              </button>
            </div>
          </div>

          {/* Animated Pipeline Strip */}
          <div className="board-reveal">
            <PipelineStrip
              activeStage={board.activeStage}
              statusMessage={board.statusMessage}
              reducedMotion={reducedMotion}
            />
          </div>

          {board.boardError && (
            <div
              role="alert"
              className="p-4 rounded-md bg-[var(--red)]/15 border border-[var(--red)]/50 text-sm text-[var(--paper)]"
            >
              {board.boardError}
            </div>
          )}

          {/* Active Match Threads & Report Form */}
          <div className="board-reveal grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <ReportForm
                busy={isBusy}
                defaultContactName={board.user?.displayName ?? undefined}
                draftPreset={draftPreset}
                onSubmitReport={board.submitReport}
              />
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-display text-2xl font-semibold text-[var(--paper)]">
                  Pinned Red-Thread Matches
                </h3>
                <span className="font-mono text-xs text-[var(--paper-muted)] tabular-nums">
                  {board.cases.length} {board.cases.length === 1 ? 'case' : 'cases'}
                </span>
              </div>

              <div ref={matchesRef} className="space-y-6">
                {board.cases.length === 0 ? (
                  <p className="p-6 rounded-lg bg-[var(--ink-surface)] border border-[var(--ink-border)] text-sm text-[var(--paper-muted)]">
                    No match threads pinned yet. Submit a lost or found report to trigger Matcher Agent.
                  </p>
                ) : (
                  board.cases.map((dossier) => (
                    <MatchCard
                      key={dossier.id}
                      dossier={dossier}
                      reducedMotion={reducedMotion}
                      onVerifyClick={handleOpenVerify}
                      onCompareClick={(id) => setCompareCaseId(id)}
                      onCloseCase={board.markCaseClosed}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Lazy-Loaded Interactive Google Evidence Map (Hyderabad, India) */}
          <div className="pt-2">
            <Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="h-[460px] rounded-lg bg-[var(--ink-surface)] border border-[var(--ink-border)] flex items-center justify-center text-sm text-[var(--paper-muted)]"
                >
                  Loading Hyderabad Interactive Evidence Map...
                </div>
              }
            >
              <EvidenceMap
                foundItems={board.foundItems}
                lostItems={board.lostItems}
                cases={board.cases}
                onTryFoundItem={handleTryFoundItem}
                onInspectCase={(id) => setCompareCaseId(id)}
                onVerifyCase={handleOpenVerify}
              />
            </Suspense>
          </div>

          {/* Real-Time Agent Activity Timeline + Dual-Party Notifications */}
          <div id="activity-log" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-4">
            <div className="lg:col-span-7">
              <AgentTimeline events={board.timeline} reducedMotion={reducedMotion} />
            </div>
            <div className="lg:col-span-5">
              <NotificationsPanel
                notifications={board.notifications}
                onMarkAllRead={board.markAllNotificationsRead}
              />
            </div>
          </div>

          {/* Quiet List of Seeded & Community Found Items */}
          <div className="pt-4">
            <FoundLedger
              foundItems={board.foundItems}
              reducedMotion={reducedMotion}
              onTryMatch={handleTryFoundItem}
            />
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--ink-border)] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[var(--paper-muted)]">
          <p className="font-display text-sm font-semibold text-[var(--paper)]">
            Sherlock: The Lost &amp; Found Detective
          </p>
          <p>
            Cloud-synced evidence board · Hyderabad Google Maps Pinboard · Server-side Gemini AI
          </p>
        </div>
      </footer>

      {/* Lazy-Loaded Accessible Focus-Trapped Ownership Verification Modal */}
      {board.activeModalCase && (
        <Suspense fallback={null}>
          <VerificationModal
            dossier={board.activeModalCase}
            busy={isBusy}
            feedbackMessage={board.lastAttemptFeedback}
            errorMessage={board.boardError}
            reducedMotion={reducedMotion}
            onClose={handleCloseVerify}
            onSubmitAnswers={board.submitVerification}
            onMarkClosed={board.markCaseClosed}
          />
        </Suspense>
      )}

      {/* Lazy-Loaded Side-by-Side Detective Magnifier & Forensic Compare Dialog */}
      {compareCase && (
        <Suspense fallback={null}>
          <ForensicCompareModal
            dossier={compareCase}
            reducedMotion={reducedMotion}
            onClose={() => setCompareCaseId(null)}
            onLaunchVerify={handleOpenVerify}
          />
        </Suspense>
      )}
    </div>
  );
}
