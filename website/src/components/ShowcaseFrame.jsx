import React, { useEffect, useState } from 'react';

/**
 * Renders a real drop-in screenshot/video from /showcase/<file> when available,
 * and gracefully displays a crisp Liquid Glass fallback UI preview when not yet dropped in.
 */
export default function ShowcaseFrame({
  file,
  alt = 'QBrowse screenshot',
  className = '',
  fadeBottom = true,
  eager = false,
  fallback = null
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [file]);

  const src = file ? `/showcase/${file}` : '';
  const isVideo = /\.(mp4|webm|mov)$/i.test(file || '');

  return (
    <div
      className={`relative overflow-hidden rounded-2xl ${
        fadeBottom ? 'showcase-fade-bottom' : ''
      } ${className}`}
    >
      {src && !failed ? (
        isVideo ? (
          <video
            src={src}
            autoPlay
            loop
            muted
            playsInline
            aria-label={alt}
            onError={() => setFailed(true)}
            className="w-full h-full object-cover object-top block"
          />
        ) : (
          <img
            src={src}
            alt={alt}
            loading={eager ? 'eager' : 'lazy'}
            onError={() => setFailed(true)}
            className="w-full h-full object-cover object-top block"
          />
        )
      ) : (
        fallback
      )}
    </div>
  );
}
