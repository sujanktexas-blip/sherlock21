import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';

interface HeaderProps {
  unreadNotifications: number;
  reducedMotion?: boolean;
}

/**
 * Noir Evidence Board top navigation bar adhering to the strict 3-zone contract:
 * [Brand title] — [4 single-line links] — [1 primary action]
 * Plus a compositor-only red evidence thread scroll progress hairline along the bottom edge.
 */
export function Header({ unreadNotifications, reducedMotion = false }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
      setScrollProgress(ratio);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [reducedMotion]);

  const links = [
    { href: '#how-it-works', label: 'How it works' },
    { href: '#detective-board', label: 'Evidence Board' },
    {
      href: '#activity-log',
      label: unreadNotifications > 0 ? `Activity (${unreadNotifications})` : 'Activity Log',
    },
    { href: '#found-ledger', label: 'Found Ledger' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#071e1b]/92 backdrop-blur-md border-b border-[var(--ink-border)]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <a
          href="#top"
          className="font-display text-xl font-semibold tracking-tight text-[var(--paper)] hover:text-[var(--amber)] transition-colors whitespace-nowrap shrink-0"
        >
          Sherlock
        </a>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="nav-link-underline text-sm font-medium text-[var(--paper-muted)] hover:text-[var(--paper)] transition-colors whitespace-nowrap shrink-0"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <a
            href="#report-form"
            className="btn-amber-sheen hidden sm:inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-sm font-semibold rounded-md bg-[var(--amber)] text-[var(--ink)] hover:bg-[var(--amber-hover)] whitespace-nowrap shrink-0"
          >
            Report Item
          </a>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="md:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-md border border-[var(--ink-border)] text-[var(--paper)] cursor-pointer"
          >
            {menuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Scroll-progress red evidence thread hairline (compositor scaleX only) */}
      {!reducedMotion && (
        <div
          aria-hidden="true"
          className="h-[2px] w-full bg-[var(--red)] origin-left will-change-transform"
          style={{ transform: `scaleX(${scrollProgress})` }}
        />
      )}

      {menuOpen && (
        <nav
          id="mobile-nav"
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[var(--ink-border)] bg-[var(--ink-surface)] px-4 py-3 space-y-1"
        >
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="block px-3 py-2.5 min-h-[44px] rounded-md text-sm font-medium text-[var(--paper)] hover:bg-[var(--ink-panel)]"
            >
              {link.label}
            </a>
          ))}
          <a
            href="#report-form"
            onClick={() => setMenuOpen(false)}
            className="block mt-2 px-3 py-2.5 min-h-[44px] rounded-md text-sm font-semibold text-center bg-[var(--amber)] text-[var(--ink)]"
          >
            Report Item
          </a>
        </nav>
      )}
    </header>
  );
}
