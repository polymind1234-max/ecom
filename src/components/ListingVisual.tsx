import { ImageOff } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ListingVisualProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
}

export function ListingVisual({
  src,
  alt,
  className = '',
  priority = false,
}: ListingVisualProps) {
  const normalizedSrc =
    src && src.startsWith('uploads/') ? `/${src}` : src;
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [normalizedSrc]);

  if (!normalizedSrc || imgError) {
    return (
      <div
        className={`w-full h-full bg-slate-100 flex flex-col items-center justify-center gap-1.5 text-slate-400 p-4 ${className}`}
      >
        <ImageOff className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span className="text-[11px] font-medium text-slate-500 text-center line-clamp-2">
          {alt || 'No photo'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={normalizedSrc}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}
