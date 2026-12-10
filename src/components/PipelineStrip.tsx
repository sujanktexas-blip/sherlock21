import { memo } from 'react';
import { ChevronRight } from 'lucide-react';
import type { PipelineStage } from '../types/index.ts';

interface PipelineStripProps {
  activeStage: PipelineStage;
  statusMessage: string;
  reducedMotion: boolean;
}

const STAGES: Array<{ id: Exclude<PipelineStage, 'idle'>; label: string }> = [
  { id: 'intake', label: 'Intake' },
  { id: 'matcher', label: 'Matcher' },
  { id: 'verifier', label: 'Verifier' },
  { id: 'notifier', label: 'Notifier' },
  { id: 'recovery', label: 'Recovery' },
];

/**
 * Animated 5-agent pipeline strip (Intake > Matcher > Verifier > Notifier > Recovery)
 * with sweeping cyan shimmer beam on the running stage and flowing handoff chevrons.
 */
export const PipelineStrip = memo(function PipelineStrip({
  activeStage,
  statusMessage,
  reducedMotion,
}: PipelineStripProps) {
  const activeIdx = STAGES.findIndex((s) => s.id === activeStage);

  return (
    <div
      aria-label="Agent pipeline progress"
      className="bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-lg p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {STAGES.map((stage, index) => {
          const isActive = activeStage === stage.id;
          const isCompleted = activeIdx > index;
          return (
            <div key={stage.id} className="flex items-center gap-2">
              <div
                aria-current={isActive ? 'step' : undefined}
                className={`relative overflow-hidden px-3.5 py-2 rounded-md border text-xs sm:text-sm font-medium transition-all duration-200 whitespace-nowrap ${
                  isActive
                    ? `border-[var(--cyan)] bg-[var(--cyan)]/15 text-[var(--cyan)] scale-[1.03] ${
                        reducedMotion ? '' : 'agent-active-pulse pipeline-shimmer'
                      }`
                    : isCompleted
                      ? 'border-[var(--red)]/55 bg-[var(--ink-panel)] text-[var(--paper)]'
                      : 'border-[var(--ink-border)] bg-[var(--ink)] text-[var(--paper-muted)]'
                }`}
              >
                <span className="font-mono text-xs mr-1.5 tabular-nums opacity-75">
                  0{index + 1}
                </span>
                {stage.label}
                {isActive && <span className="sr-only"> (active)</span>}
              </div>

              {index < STAGES.length - 1 && (
                <ChevronRight
                  className={`w-4 h-4 shrink-0 transition-colors duration-200 ${
                    isActive && !reducedMotion
                      ? 'text-[var(--cyan)] chevron-flow-active'
                      : isCompleted
                        ? 'text-[var(--red)]/80'
                        : 'text-[var(--paper-muted)]/45'
                  }`}
                  aria-hidden="true"
                />
              )}
            </div>
          );
        })}
      </div>

      <div aria-live="polite" aria-atomic="true" className="text-xs sm:text-sm text-[var(--paper-muted)]">
        {statusMessage || 'Pipeline idle — submit a report or open verification to watch agents execute.'}
      </div>
    </div>
  );
});
