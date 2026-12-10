import { useEffect, useRef, useState } from 'react';

interface HowItWorksSectionProps {
  reducedMotion: boolean;
}

const AGENT_STEPS = [
  {
    step: '01',
    name: 'Intake Agent',
    role: 'Visual & textual forensics',
    description:
      'Reads the uploaded photograph and description via Gemini Flash. Extracts category, brand, color, and public traits—while sealing photo-only hidden_details away from public view. Never fabricates unknown attributes.',
  },
  {
    step: '02',
    name: 'Matcher Agent',
    role: 'Hard filters before AI scoring',
    description:
      'Eliminates impossible pairs deterministically first (same category, found time >= lost time, Haversine distance <= 5 km, open items only). Sends only the 3 nearest candidates to Gemini, weighing unique marks above color.',
  },
  {
    step: '03',
    name: 'Verifier Agent',
    role: 'Blind questions & deterministic verdict',
    description:
      'Writes 3 concise questions (easy, medium, hard) exclusively from hidden_details without leaking answers. Grades replies by meaning, then hands grades to plain TypeScript decide() for VERIFIED, RETRY, LOCKED, or ESCALATED.',
  },
  {
    step: '04',
    name: 'Notifier Agent',
    role: 'Dual-party privacy gate',
    description:
      'Alerts both item owner and finder on every milestone. Finder contact details and exact coordinates remain strictly withheld until the deterministic decision engine records VERIFIED (>= 80%).',
  },
  {
    step: '05',
    name: 'Recovery Agent',
    role: 'Safe daytime public handover',
    description:
      'Proposes a staffed, well-lit public venue convenient to both rounded neighborhoods along with a daytime handover window and safety checklist, then marks the dossier CLOSED.',
  },
] as const;

/**
 * Editorial "How it works" section powered by GSAP ScrollTrigger:
 * - Smoothly draws a vertical red evidence spine (`scaleY` scrub) as the user scrolls
 * - Glides each agent card in sequentially (`x: -24 -> 0, opacity: 0 -> 1`) and illuminates the active node
 * - Under `prefers-reduced-motion: reduce`, renders all 5 steps statically without ScrollTrigger
 */
export function HowItWorksSection({ reducedMotion }: HowItWorksSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const listWrapRef = useRef<HTMLDivElement | null>(null);
  const spineRef = useRef<HTMLDivElement | null>(null);
  const [litIndex, setLitIndex] = useState<number>(reducedMotion ? AGENT_STEPS.length - 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      setLitIndex(AGENT_STEPS.length - 1);
      return;
    }

    let revertFn: (() => void) | null = null;
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        gsap.registerPlugin(ScrollTrigger);
        if (!sectionRef.current) return;

        const ctx = gsap.context(() => {
          // Section heading glide-in
          gsap.fromTo(
            '.how-intro',
            { y: 22, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: sectionRef.current,
                start: 'top 80%',
                once: true,
              },
            },
          );

          // Scrubbed vertical red evidence thread growing downward with scroll
          if (spineRef.current && listWrapRef.current) {
            gsap.fromTo(
              spineRef.current,
              { scaleY: 0 },
              {
                scaleY: 1,
                ease: 'none',
                scrollTrigger: {
                  trigger: listWrapRef.current,
                  start: 'top 72%',
                  end: 'bottom 58%',
                  scrub: 0.5,
                },
              },
            );
          }

          // Sequential card glides & active lighting
          const cards = gsap.utils.toArray<HTMLElement>('.agent-scroll-step');
          cards.forEach((el, index) => {
            gsap.fromTo(
              el,
              { x: -24, opacity: 0 },
              {
                x: 0,
                opacity: 1,
                duration: 0.6,
                ease: 'power3.out',
                scrollTrigger: {
                  trigger: el,
                  start: 'top 84%',
                  once: true,
                },
              },
            );

            ScrollTrigger.create({
              trigger: el,
              start: 'top 72%',
              end: 'bottom 35%',
              onEnter: () => setLitIndex((prev) => Math.max(prev, index)),
              onEnterBack: () => setLitIndex(index),
            });
          });
        }, sectionRef);

        revertFn = () => ctx.revert();
      })
      .catch(() => {
        setLitIndex(AGENT_STEPS.length - 1);
      });

    return () => {
      revertFn?.();
    };
  }, [reducedMotion]);

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      aria-labelledby="how-it-works-heading"
      className="py-20 sm:py-24 border-b border-[var(--ink-border)]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="how-intro max-w-[66ch]">
          <p className="text-sm font-medium text-[var(--cyan)]">How the investigation works</p>
          <h2
            id="how-it-works-heading"
            className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-[var(--paper)] leading-tight"
          >
            Five agents working along one thread of evidence
          </h2>
          <p className="mt-3 text-base text-[var(--paper-muted)] leading-relaxed">
            Every claim follows a validated state machine from initial match to confirmed recovery,
            keeping AI reasoning transparent and security boundaries deterministic.
          </p>
        </div>

        <div ref={listWrapRef} className="relative mt-12 max-w-3xl">
          {/* Background track + GSAP ScrollTrigger scrubbed red evidence spine */}
          <div
            aria-hidden="true"
            className="absolute left-[19px] sm:left-[21px] top-6 bottom-6 w-[2px] bg-[var(--ink-border)]"
          />
          <div
            ref={spineRef}
            aria-hidden="true"
            className="absolute left-[19px] sm:left-[21px] top-6 bottom-6 w-[2px] bg-[var(--red)] origin-top will-change-transform"
            style={reducedMotion ? { transform: 'scaleY(1)' } : undefined}
          />

          <ol className="space-y-6">
            {AGENT_STEPS.map((agent, idx) => {
              const isLit = reducedMotion || idx <= litIndex;
              const isCurrent = !reducedMotion && idx === litIndex;
              return (
                <li
                  key={agent.step}
                  className={`agent-scroll-step noir-card-lift relative pl-10 sm:pl-12 py-5 pr-5 rounded-lg border transition-colors duration-300 ${
                    isCurrent
                      ? 'bg-[var(--ink-panel)] border-[var(--cyan)]/75 shadow-[0_0_28px_-12px_rgba(90,209,230,0.45)]'
                      : isLit
                        ? 'bg-[var(--ink-surface)] border-[var(--ink-border)]'
                        : 'bg-[var(--ink)] border-[var(--ink-border)]/50'
                  }`}
                >
                  {/* Evidence thread connector node */}
                  <span
                    aria-hidden="true"
                    className={`absolute left-3.5 sm:left-4 top-6 w-3 h-3 rounded-full border-2 transition-transform duration-300 ${
                      isCurrent
                        ? 'bg-[var(--cyan)] border-[var(--cyan)] scale-125 shadow-[0_0_12px_rgba(90,209,230,0.85)]'
                        : isLit
                          ? 'bg-[var(--red)] border-[var(--red)] scale-100'
                          : 'bg-[var(--ink)] border-[var(--paper-muted)]/40 scale-90'
                    }`}
                  />

                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-xs font-semibold text-[var(--cyan)] tabular-nums">
                      {agent.step}.
                    </span>
                    <h3 className="font-display text-xl font-semibold text-[var(--paper)]">
                      {agent.name}
                    </h3>
                    <span aria-hidden="true" className="text-[var(--paper-muted)]">
                      ·
                    </span>
                    <span className="text-sm text-[var(--amber)] font-medium">{agent.role}</span>
                  </div>

                  <p className="mt-2 text-sm sm:text-base text-[var(--paper-muted)] leading-relaxed max-w-[66ch]">
                    {agent.description}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
