import { memo, useEffect, useRef } from 'react';
import type { AgentActivityEvent } from '../types/index.ts';

interface AgentTimelineProps {
  events: AgentActivityEvent[];
  reducedMotion: boolean;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function getToneLabel(tone: AgentActivityEvent['tone']): { text: string; colorClass: string } {
  if (tone === 'success') return { text: 'Verified / Match', colorClass: 'text-[var(--emerald)]' };
  if (tone === 'danger') return { text: 'Locked', colorClass: 'text-[var(--red)]' };
  if (tone === 'warning') return { text: 'Attention', colorClass: 'text-[var(--amber)]' };
  return { text: 'Logged', colorClass: 'text-[var(--cyan)]' };
}

/**
 * Staggered Agent Activity Timeline.
 * Every entry shows explicit agent text labels (never color alone) and announces updates via aria-live.
 */
export const AgentTimeline = memo(function AgentTimeline({
  events,
  reducedMotion,
}: AgentTimelineProps) {
  const listRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    if (reducedMotion || !listRef.current || events.length === 0) return;
    let ctx: { revert: () => void } | null = null;
    import('gsap')
      .then(({ gsap }) => {
        if (!listRef.current) return;
        const newest = listRef.current.querySelectorAll('.timeline-entry');
        const target = Array.from(newest).slice(0, 4);
        ctx = gsap.context(() => {
          gsap.fromTo(
            target,
            { opacity: 0, y: 12 },
            { opacity: 1, y: 0, duration: 0.4, stagger: 0.06, ease: 'power2.out' },
          );
        }, listRef);
      })
      .catch(() => {});
    return () => ctx?.revert();
  }, [events.length, reducedMotion]);

  return (
    <section
      aria-labelledby="timeline-heading"
      className="bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-lg p-5 sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[var(--ink-border)]">
        <h3 id="timeline-heading" className="font-display text-xl font-semibold text-[var(--paper)]">
          Agent Activity Timeline
        </h3>
        <span className="font-mono text-xs text-[var(--paper-muted)] tabular-nums">
          {events.length} {events.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      <ol
        ref={listRef}
        aria-live="polite"
        aria-atomic="false"
        className="mt-4 divide-y divide-[var(--ink-border)] max-h-[540px] overflow-y-auto pr-1"
      >
        {events.map((evt) => {
          const meta = getToneLabel(evt.tone);
          return (
            <li key={evt.id} className="timeline-entry py-4 first:pt-1 last:pb-0 space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 text-[var(--paper-muted)]">
                  <span className="font-semibold text-[var(--cyan)]">{evt.agent}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-medium ${meta.colorClass}`}>{meta.text}</span>
                  {evt.scoreLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-[var(--paper)] tabular-nums">
                        {evt.scoreLabel}
                      </span>
                    </>
                  )}
                  {evt.offlineFallback && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--amber)]">Offline fallback</span>
                    </>
                  )}
                </div>
                <time dateTime={evt.timestamp} className="font-mono text-[var(--paper-muted)] tabular-nums">
                  {formatTime(evt.timestamp)}
                </time>
              </div>
              <p className="text-sm font-medium text-[var(--paper)]">{evt.action}</p>
              <p className="text-xs sm:text-sm text-[var(--paper-muted)] leading-relaxed max-w-[66ch]">
                {evt.reasoning}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
});
