import { useCallback, useRef, useState } from 'react';
import { Search } from 'lucide-react';

export interface LoupeCoord {
  xPct: number; // 0..100
  yPct: number; // 0..100
  active: boolean;
}

interface EvidenceLoupeProps {
  src: string;
  alt: string;
  accent?: 'amber' | 'cyan';
  zoom?: number;
  reducedMotion?: boolean;
  syncCoord?: LoupeCoord | null;
  onCoordChange?: (coord: LoupeCoord) => void;
  sealedWatermark?: string;
}

/**
 * Tactile Detective Magnifying Loupe:
 * - Hover, touch-drag, or keyboard-inspect (Enter/Space + Arrow keys) to magnify evidence photos.
 * - Optional synchronized coordinates so Lost & Found evidence can be inspected in tandem.
 */
export function EvidenceLoupe({
  src,
  alt,
  accent = 'amber',
  zoom = 2.5,
  reducedMotion = false,
  syncCoord = null,
  onCoordChange,
  sealedWatermark,
}: EvidenceLoupeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [localCoord, setLocalCoord] = useState<LoupeCoord>({ xPct: 50, yPct: 50, active: false });
  const [imgError, setImgError] = useState(false);

  const activeCoord = syncCoord?.active ? syncCoord : localCoord;

  const updateFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
      const next: LoupeCoord = { xPct, yPct, active: true };
      setLocalCoord(next);
      onCoordChange?.(next);
    },
    [onCoordChange],
  );

  const deactivate = useCallback(() => {
    const next: LoupeCoord = { ...localCoord, active: false };
    setLocalCoord(next);
    onCoordChange?.(next);
  }, [localCoord, onCoordChange]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const next: LoupeCoord = {
        xPct: localCoord.xPct,
        yPct: localCoord.yPct,
        active: !activeCoord.active,
      };
      setLocalCoord(next);
      onCoordChange?.(next);
      return;
    }
    if (!activeCoord.active) return;
    const step = 8;
    let xPct = activeCoord.xPct;
    let yPct = activeCoord.yPct;
    if (e.key === 'ArrowLeft') xPct = Math.max(0, xPct - step);
    else if (e.key === 'ArrowRight') xPct = Math.min(100, xPct + step);
    else if (e.key === 'ArrowUp') yPct = Math.max(0, yPct - step);
    else if (e.key === 'ArrowDown') yPct = Math.min(100, yPct + step);
    else if (e.key === 'Escape') {
      deactivate();
      return;
    } else {
      return;
    }
    e.preventDefault();
    const next: LoupeCoord = { xPct, yPct, active: true };
    setLocalCoord(next);
    onCoordChange?.(next);
  };

  const borderColor = accent === 'amber' ? 'border-[var(--amber)]' : 'border-[var(--cyan)]';
  const reticleColor = accent === 'amber' ? 'rgba(251, 191, 36, 0.8)' : 'rgba(56, 189, 248, 0.82)';
  const loupeSize = 152;

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        role="application"
        tabIndex={0}
        aria-label={`${alt}. Hover, drag, or press Enter and use arrow keys to inspect with ${zoom.toFixed(1)}x detective magnifier.`}
        onPointerEnter={(e) => updateFromClientPoint(e.clientX, e.clientY)}
        onPointerMove={(e) => updateFromClientPoint(e.clientX, e.clientY)}
        onPointerLeave={deactivate}
        onKeyDown={handleKeyDown}
        className="relative aspect-[4/3] w-full rounded-md overflow-hidden border border-[var(--ink-border)] bg-[var(--ink)] select-none cursor-crosshair touch-none focus-visible:outline-2 focus-visible:outline-[var(--amber)]"
      >
        {!imgError && src ? (
          <img
            src={src}
            alt={alt}
            decoding="async"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover pointer-events-none"
            draggable={false}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-[var(--paper-muted)] p-4 text-center">
            Evidence photograph unavailable
          </div>
        )}

        {/* Subtle idle hint */}
        {!activeCoord.active && !imgError && src && (
          <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded bg-[var(--ink)]/85 border border-[var(--ink-border)] text-[11px] font-mono text-[var(--paper-muted)] inline-flex items-center gap-1.5 pointer-events-none">
            <Search className="w-3 h-3 text-[var(--amber)]" aria-hidden="true" />
            <span>Hover or press Enter to magnify ({zoom.toFixed(1)}x)</span>
          </div>
        )}

        {sealedWatermark && (
          <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-[var(--ink)]/85 border border-[var(--ink-border)] text-[11px] font-mono text-[var(--paper-muted)] pointer-events-none">
            {sealedWatermark}
          </div>
        )}

        {/* Circular Magnifier Glass Lens */}
        {activeCoord.active && !imgError && src && (
          <div
            aria-hidden="true"
            className={`absolute rounded-full pointer-events-none border-2 ${borderColor} shadow-[0_14px_34px_rgba(0,0,0,0.8)] ${
              reducedMotion ? '' : 'transition-opacity duration-100'
            }`}
            style={{
              width: `${loupeSize}px`,
              height: `${loupeSize}px`,
              left: `calc(${activeCoord.xPct}% - ${loupeSize / 2}px)`,
              top: `calc(${activeCoord.yPct}% - ${loupeSize / 2}px)`,
              backgroundImage: `url("${src}")`,
              backgroundRepeat: 'no-repeat',
              backgroundSize: `${zoom * 100}% ${zoom * 100}%`,
              backgroundPosition: `${activeCoord.xPct}% ${activeCoord.yPct}%`,
              boxShadow: `0 12px 32px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(255,255,255,0.16)`,
            }}
          >
            {/* Precision forensic crosshair inside lens */}
            <div
              className="absolute left-1/2 top-2 bottom-2 w-px -translate-x-1/2"
              style={{ backgroundColor: reticleColor, opacity: 0.45 }}
            />
            <div
              className="absolute top-1/2 left-2 right-2 h-px -translate-y-1/2"
              style={{ backgroundColor: reticleColor, opacity: 0.45 }}
            />
            <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[var(--ink)]/85 font-mono text-[10px] text-[var(--paper)] tabular-nums">
              {zoom.toFixed(1)}x
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
