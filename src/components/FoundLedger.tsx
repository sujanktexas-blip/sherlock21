import { memo, useEffect, useRef } from 'react';
import type { ItemReport } from '../types/index.ts';
import { formatRoundedCoords } from '../lib/haversine.ts';
import { toPublicReportView } from '../lib/privacy.ts';
import { EvidenceImage } from './EvidenceImage.tsx';

interface FoundLedgerProps {
  foundItems: ItemReport[];
  reducedMotion?: boolean;
  onTryMatch?: (foundItemId: string) => void;
}

function relativeHours(iso: string): string {
  const diffHours = Math.max(0.1, (Date.now() - Date.parse(iso)) / (1000 * 60 * 60));
  if (diffHours < 1) {
    return `${Math.round(diffHours * 60)}m ago`;
  }
  return `${Math.round(diffHours)}h ago`;
}

/**
 * Quiet editorial list of seeded/open found items with ScrollTrigger staggered reveal & subtle row hover motion.
 * Enforces privacy strictly: rounds coordinates to 2 decimals, hides `hidden_details`,
 * and never exposes finder contact details.
 */
export const FoundLedger = memo(function FoundLedger({
  foundItems,
  reducedMotion = false,
  onTryMatch,
}: FoundLedgerProps) {
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (reducedMotion || !listRef.current || foundItems.length === 0) return;
    let revertFn: (() => void) | null = null;
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        gsap.registerPlugin(ScrollTrigger);
        if (!listRef.current) return;
        const ctx = gsap.context(() => {
          gsap.fromTo(
            '.ledger-row',
            { y: 18, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.48,
              stagger: 0.07,
              ease: 'power2.out',
              scrollTrigger: {
                trigger: listRef.current,
                start: 'top 84%',
                once: true,
              },
            },
          );
        }, listRef);
        revertFn = () => ctx.revert();
      })
      .catch(() => {});
    return () => revertFn?.();
  }, [foundItems.length, reducedMotion]);

  return (
    <section id="found-ledger" aria-labelledby="found-ledger-heading" className="space-y-5">
      <div className="max-w-[66ch]">
        <h3 id="found-ledger-heading" className="font-display text-2xl font-semibold text-[var(--paper)]">
          Found Evidence Ledger (Last 24 Hours)
        </h3>
        <p className="mt-1 text-sm text-[var(--paper-muted)]">
          Six pre-catalogued found items across Hyderabad, India (HITEC City, Madhapur &amp; Jubilee
          Hills). Pick any open item to pre-fill a lost report with your own owner name — private
          photo clues and finder identity stay sealed until blind verification passes.
        </p>
      </div>

      <ul ref={listRef} className="divide-y divide-[var(--ink-border)] border-y border-[var(--ink-border)]">
        {foundItems.map((raw) => {
          const item = toPublicReportView(raw, null);
          return (
            <li
              key={item.id}
              className="ledger-row group py-4 px-2 -mx-2 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--ink-surface)]/70 transition-colors duration-200"
            >
              <div className="flex items-start gap-4 min-w-0">
                <div className="w-20 h-15 rounded-md overflow-hidden border border-[var(--ink-border)] shrink-0">
                  <EvidenceImage
                    src={item.photoUrl}
                    alt={item.photoAlt}
                    title={item.title}
                    className="w-full h-full noir-thumb-zoom"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--paper-muted)]">
                    <span className="capitalize font-semibold text-[var(--cyan)]">
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.color ?? 'Unspecified color'}</span>
                    {item.brand && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.brand}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{raw.status}</span>
                  </div>
                  <p className="font-display text-base font-semibold text-[var(--paper)] group-hover:text-[var(--amber)] transition-colors duration-200">
                    {item.title}
                  </p>
                  <p className="text-xs sm:text-sm text-[var(--paper-muted)] max-w-[62ch]">
                    {item.description}
                  </p>
                </div>
              </div>

              <div className="sm:text-right shrink-0 space-y-1.5 text-xs">
                <p
                  className="text-[var(--paper)] font-medium"
                  title={`Approx. ${formatRoundedCoords(item.location.lat, item.location.lng)}`}
                >
                  {item.location.name}
                </p>
                <p className="text-[var(--paper-muted)]">
                  Found {relativeHours(item.occurredAt)} · {item.hiddenDetailsCount} private clues sealed
                </p>
                {onTryMatch && raw.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => onTryMatch(raw.id)}
                    className="inline-flex items-center min-h-[34px] px-3 py-1 text-xs font-medium rounded-md border border-[var(--amber)]/50 text-[var(--amber)] hover:bg-[var(--amber)] hover:text-[var(--ink)] active:scale-[0.97] transition-all duration-150 cursor-pointer"
                  >
                    Try Lost Match
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
