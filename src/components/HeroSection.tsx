import { useEffect, useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { NoirHeroCanvas } from './NoirHeroCanvas.tsx';

interface HeroSectionProps {
  reducedMotion: boolean;
  foundCount: number;
  caseCount: number;
}

/**
 * Full-bleed Noir Evidence Board Hero:
 * - Lazy-loaded Three.js canvas (aria-hidden) with 3D orbital beacons, sonar waves, signal pulses, and red thread
 * - Masked cinematic line-by-line serif headline reveal via GSAP (or static when reduced-motion is active)
 * - Animated evidence red underline sweep & sheen primary CTA
 */
export function HeroSection({ reducedMotion, foundCount, caseCount }: HeroSectionProps) {
  const heroContentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reducedMotion || !heroContentRef.current) {
      return;
    }

    let ctx: { revert: () => void } | null = null;
    import('gsap')
      .then(({ gsap }) => {
        if (!heroContentRef.current) return;
        ctx = gsap.context(() => {
          const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });
          tl.fromTo(
            '.hero-kicker',
            { y: 14, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.55 },
          )
            .fromTo(
              '.hero-line-inner',
              { yPercent: 112, opacity: 0 },
              {
                yPercent: 0,
                opacity: 1,
                duration: 0.85,
                stagger: 0.14,
              },
              '-=0.35',
            )
            .fromTo(
              '.hero-stagger',
              { y: 18, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: 0.65,
                stagger: 0.1,
                ease: 'power3.out',
              },
              '-=0.42',
            );
        }, heroContentRef);
      })
      .catch(() => {
        // Keep headline visible statically if GSAP import fails
      });

    return () => {
      ctx?.revert();
    };
  }, [reducedMotion]);

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative min-h-[82vh] flex items-center border-b border-[var(--ink-border)] overflow-hidden"
    >
      <NoirHeroCanvas reducedMotion={reducedMotion} />

      {/* Measured left contrast scrim for WCAG AA legibility over particles */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(7,30,27,0.92) 0%, rgba(7,30,27,0.72) 52%, rgba(7,30,27,0.22) 100%)',
        }}
      />

      <div
        ref={heroContentRef}
        className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28"
      >
        <div className="max-w-[60ch] space-y-6">
          <p className="hero-kicker text-sm font-medium text-[var(--cyan)]">
            Sherlock — Autonomous Lost &amp; Found Investigation
          </p>

          <h1
            id="hero-heading"
            className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-[var(--paper)] leading-[1.1]"
          >
            <span className="block overflow-hidden pb-1">
              <span className="hero-line-inner block">Follow the red thread</span>
            </span>
            <span className="block overflow-hidden pb-1">
              <span className="hero-line-inner block">from lost to found,</span>
            </span>
            <span className="block overflow-hidden pb-2">
              <span className="hero-line-inner relative inline-block text-[var(--amber)]">
                without leaking a clue.
                <span
                  aria-hidden="true"
                  className={`block h-[2px] mt-1 bg-[var(--red)] rounded-full ${
                    reducedMotion ? '' : 'hero-thread-underline'
                  }`}
                />
              </span>
            </span>
          </h1>

          <div className="space-y-7">
            <p className="hero-stagger text-base sm:text-lg text-[var(--paper-muted)] leading-relaxed max-w-[58ch]">
              Five specialized agents inspect evidence photos, filter candidates by Haversine
              proximity, quiz claimants on hidden visual marks, and unlock finder contact only
              after deterministic proof of ownership.
            </p>

            <div className="hero-stagger flex flex-wrap items-center gap-4">
              <a
                href="#detective-board"
                className="btn-amber-sheen inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 text-sm font-semibold rounded-md bg-[var(--amber)] text-[var(--ink)] hover:bg-[var(--amber-hover)] whitespace-nowrap"
              >
                Open Detective Board
                <ArrowDown
                  className={`w-4 h-4 ${reducedMotion ? '' : 'float-chevron'}`}
                  aria-hidden="true"
                />
              </a>

              <a
                href="#how-it-works"
                className="inline-flex items-center justify-center min-h-[46px] px-5 py-3 text-sm font-medium rounded-md border border-[var(--ink-border)] text-[var(--paper)] hover:border-[var(--cyan)] hover:text-[var(--cyan)] hover:-translate-y-0.5 transition-all duration-200 whitespace-nowrap"
              >
                Inspect the 5 Agents
              </a>
            </div>

            <div className="hero-stagger pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--paper-muted)]">
              <span>
                <strong className="font-mono text-[var(--amber)] tabular-nums">LOST</strong> amber node
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-[var(--cyan)] tabular-nums">FOUND</strong> cyan node
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-[var(--red)] tabular-nums">THREAD</strong> verified match
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[var(--paper)]">
                {foundCount} found items · {caseCount} active {caseCount === 1 ? 'case' : 'cases'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
