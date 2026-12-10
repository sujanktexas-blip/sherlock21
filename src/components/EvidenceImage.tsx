import { memo, useState } from 'react';
import { ImageOff } from 'lucide-react';

interface EvidenceImageProps {
  src: string;
  alt: string;
  title?: string;
  className?: string;
}

/**
 * Resilient Noir evidence photograph viewer with graceful fallback if loading fails.
 */
export const EvidenceImage = memo(function EvidenceImage({
  src,
  alt,
  title,
  className = '',
}: EvidenceImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-[var(--ink-panel)] text-[var(--paper-muted)] p-4 text-center ${className}`}
      >
        <ImageOff className="w-6 h-6 mb-1.5 opacity-60" aria-hidden="true" />
        <span className="text-xs">{title ?? 'Evidence photo'}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      loading="lazy"
      decoding="async"
      className={`object-cover ${className}`}
    />
  );
});
