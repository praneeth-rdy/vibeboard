export const BRAND_NAME = 'vibeboard'
export const BRAND_TAGLINE = 'think out loud, infinitely.'

/** Squishy gradient blob + hand-drawn "v" squiggle + lime sparkle. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="vb-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C5CFF" />
          <stop offset="1" stopColor="#FF4FD8" />
        </linearGradient>
      </defs>
      <path d="M14 4h36c6 0 10 4 10 10v34c0 8-5 12-12 12H16C8 60 4 56 4 48V14C4 8 8 4 14 4z" fill="url(#vb-g)" />
      <path d="M17 22c4 0 6 3 8 9l5 14c1 2 3 2 4 0l9-22c1-3 3-4 6-4" fill="none" stroke="#fff" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M50 8l1.6 4.4L56 14l-4.4 1.6L50 20l-1.6-4.4L44 14l4.4-1.6z" fill="#C6FF3D" />
    </svg>
  )
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-bold tracking-tight ${className}`}>
      vibe<span className="gradient-text">board</span>
    </span>
  )
}
