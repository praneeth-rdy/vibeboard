import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './app/App'
import { useUi } from './canvas/ui'
import { useBoard } from './model/store'
import { clearMeasureCache } from './model/text'
import { relayoutAll } from './model/commands'
import { startSync } from './sync/state'
import { reloadOnStaleChunks } from './lib/staleChunks'

document.documentElement.classList.toggle('dark', useUi.getState().dark)

// Text is measured with canvas; re-measure once the web fonts are ready.
document.fonts?.ready.then(() => {
  clearMeasureCache()
  if (useBoard.getState().boardId) relayoutAll()
  useBoard.setState((s) => ({ fontEpoch: s.fontEpoch + 1 }))
})

// Optional account sync: only when the auth cookie is present does this load Supabase (a separate chunk).
// Signed-out visitors make no request.
startSync()

reloadOnStaleChunks()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

/*
 * Landing splash (index.html): the logo build plays on every page load. Keep it until the animation
 * has finished (about 1.2s from when the splash appeared) and the app has painted, then fade it out.
 * With reduced motion it shows the final frame and leaves as soon as the app is ready.
 */
const SPLASH_MIN_MS = 1300
function hideSplash() {
  const splash = document.getElementById('splash')
  if (!splash) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const start = (window as unknown as { __splashStart?: number }).__splashStart ?? 0
  const wait = reduced ? 0 : Math.max(0, SPLASH_MIN_MS - (performance.now() - start))
  setTimeout(() => {
    splash.classList.add('out')
    setTimeout(() => splash.remove(), 250)
  }, wait)
}
requestAnimationFrame(() => requestAnimationFrame(hideSplash))
