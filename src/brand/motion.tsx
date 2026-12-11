/*
 * Activity indicators from the brand kit (brand/animation/*.svg), as components.
 * Same paths and timings as the files; the graphite parts that are not the logo tile use
 * currentColor so they stay visible in dark mode. Every one stops on its final frame
 * when reduced motion is on.
 */
import { useEffect, useId, useState, type ReactNode } from 'react'

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const REDUCED = '@media(prefers-reduced-motion:reduce){*{animation:none!important}}'

/** Board loading: the wave scrolls through the tile, 1.1s per crest. Opening or importing a board. */
export function BoardLoading({ size = 96, label = 'Opening board' }: { size?: number; label?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={(size * 3) / 4} viewBox="0 0 160 120" role="img" aria-label={label}>
      <style>{`.w${id}{animation:w${id} 1.1s linear infinite}@keyframes w${id}{to{transform:translateX(78px)}}${REDUCED}`}</style>
      <defs>
        <clipPath id={`c${id}`}>
          <rect x="48" y="28" width="64" height="64" rx="15" />
        </clipPath>
      </defs>
      <rect x="48" y="28" width="64" height="64" rx="15" fill="#1F2329" stroke="var(--logo-edge)" strokeWidth="3" />
      <g clipPath={`url(#c${id})`}>
        <g className={`w${id}`}>
          <path
            d="M-78 60 c13 0 13-14 26-14 c13 0 13 28 26 28 c13 0 13-14 26-14 c13 0 13-14 26-14 c13 0 13 28 26 28 c13 0 13-14 26-14 c13 0 13-14 26-14 c13 0 13 28 26 28 c13 0 13-14 26-14 c13 0 13-14 26-14 c13 0 13 28 26 28 c13 0 13-14 26-14"
            fill="none"
            stroke="#F4F4F2"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
        </g>
      </g>
    </svg>
  )
}

/** Inline busy: three dots in wave phase, 1.2s. Replaces a button label without changing its width. */
export function InlineBusy({ height = 18, label = 'Working' }: { height?: number; label?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg height={height} width={(height * 4) / 3} viewBox="40 36 80 48" role="img" aria-label={label}>
      <style>{`.d${id}{animation:d${id} 1.2s cubic-bezier(.45,0,.55,1) infinite}@keyframes d${id}{0%,100%{transform:translateY(8px)}50%{transform:translateY(-8px)}}${REDUCED}`}</style>
      <circle className={`d${id}`} cx="56" cy="60" r="7" fill="#8EA2E4" />
      <circle className={`d${id}`} style={{ animationDelay: '0.14s' }} cx="80" cy="60" r="7" fill="currentColor" />
      <circle className={`d${id}`} style={{ animationDelay: '0.28s' }} cx="104" cy="60" r="7" fill="currentColor" />
    </svg>
  )
}

/** Progress bar: indeterminate, accent, 1.4s. Top of a dialog during a long export. */
export function ProgressBar({ label = 'Exporting' }: { label?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className="block h-[3px] w-full" viewBox="0 0 120 6" preserveAspectRatio="none" role="progressbar" aria-label={label}>
      <style>{`.p${id}{animation:p${id} 1.4s cubic-bezier(.65,0,.35,1) infinite}@keyframes p${id}{0%{transform:translateX(-50px)}100%{transform:translateX(130px)}}${REDUCED}`}</style>
      <rect width="120" height="6" fill="currentColor" fillOpacity=".12" />
      <rect className={`p${id}`} width="44" height="6" fill="var(--accent)" />
    </svg>
  )
}

/** Saving to saved: periwinkle pulse, then a check. Shown next to the board name. Plays once. */
export function SavingMark({ size = 16, saving }: { size?: number; saving: boolean }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="60 40 40 40" aria-hidden>
      <style>{`.s${id}{transform-box:fill-box;transform-origin:center;animation:s${id} 1.2s ease-in-out infinite}@keyframes s${id}{0%,100%{transform:scale(.7);opacity:.5}50%{transform:scale(1.1);opacity:1}}.k${id}{stroke-dasharray:1;animation:k${id} .5s cubic-bezier(.65,0,.35,1) both}@keyframes k${id}{from{stroke-dashoffset:1}}@media(prefers-reduced-motion:reduce){*{animation:none!important;stroke-dashoffset:0!important}}`}</style>
      <circle className={saving ? `s${id}` : undefined} cx="80" cy="60" r="18" fill="#8EA2E4" />
      {!saving && <path className={`k${id}`} pathLength={1} d="M72 60l6 6 11-12" fill="none" stroke="#1F2329" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

/** Working: the dot rides the wave and back, 1.6s. Imports, exports and long operations. */
export function DotRide({ width = 64, label = 'Working' }: { width?: number; label?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={width} height={(width * 3) / 8} viewBox="12 38 136 52" role="img" aria-label={label}>
      <path id={`r${id}`} d="M20 66 C40 66 44 46 64 46 C84 46 88 82 108 82 C124 82 132 66 140 66" fill="none" stroke="currentColor" strokeOpacity=".22" strokeWidth="5" strokeLinecap="round" />
      {/* SMIL ignores the reduced-motion media query, so stop it here: the dot rests on the first crest */}
      {reducedMotion() ? (
        <circle cx="64" cy="46" r="7" fill="#8EA2E4" stroke="currentColor" strokeWidth="2.5" />
      ) : (
        <circle r="7" fill="#8EA2E4" stroke="currentColor" strokeWidth="2.5">
          <animateMotion dur="1.6s" repeatCount="indefinite" keyPoints="0;1;0" keyTimes="0;.5;1" calcMode="spline" keySplines=".65 0 .35 1;.65 0 .35 1">
            <mpath href={`#r${id}`} />
          </animateMotion>
        </circle>
      )}
    </svg>
  )
}

/** Show a loader only once the wait is long enough to notice, so quick loads don't flash. */
export function Delayed({ ms = 150, children }: { ms?: number; children: ReactNode }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShow(true), ms)
    return () => clearTimeout(t)
  }, [ms])
  return show ? <>{children}</> : null
}
