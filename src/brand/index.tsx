import { useId } from 'react'

export const BRAND_NAME = 'vibeboard'
/** The one brand line: lowercase, with the period. */
export const BRAND_LINE = 'think out loud, infinitely.'
/** The descriptor, where a sentence is needed. */
export const BRAND_TAGLINE = 'An infinite canvas for thinking things through.'

/**
 * The mark: a board (graphite tile) crossed edge to edge by a single wave, the "vibe".
 * The wave is clipped by the tile so it reads as continuing beyond it, like the canvas.
 */
export const WAVE = 'M-2 36 C10 36 12 21 24 21 C36 21 38 43 50 43 C58 43 62 33 66 33'

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  const clip = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <clipPath id={clip}>
          <rect width="64" height="64" rx="15" />
        </clipPath>
      </defs>
      <rect width="64" height="64" rx="15" fill="#1F2329" style={{ stroke: 'var(--logo-edge)', strokeWidth: 3 }} />
      <g clipPath={`url(#${clip})`}>
        <path d={WAVE} fill="none" stroke="#F4F4F2" strokeWidth="5.5" strokeLinecap="round" />
      </g>
      <circle cx="24" cy="21" r="5" fill="#8EA2E4" stroke="#1F2329" strokeWidth="2.5" />
    </svg>
  )
}

export function Wordmark({ className = '' }: { className?: string }) {
  return <span className={`font-semibold tracking-[-0.01em] ${className}`}>vibeboard</span>
}
