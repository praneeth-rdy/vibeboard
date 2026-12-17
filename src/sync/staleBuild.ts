// A signed-in visitor can be running an old copy of the app from the offline cache. Each deploy replaces
// the sync engine's file, so that old copy asks for a file the server no longer has: the import fails even
// though the browser is online. When that happens, fetch the new service worker, let it take over, and
// reload once into the new version. A session flag stops this from ever looping.
const FLAG = 'vibeboard:stale-build-reload'

export function staleBuildReloaded(): boolean {
  try {
    return sessionStorage.getItem(FLAG) === '1'
  } catch {
    return false
  }
}

/** Call after the engine started: a later deploy may need one more reload. */
export function clearStaleBuildFlag() {
  try {
    sessionStorage.removeItem(FLAG)
  } catch {
    /* storage unavailable */
  }
}

/**
 * Returns true if a reload into the new version is under way. Only when online, with a service worker,
 * and not already tried in this tab session.
 */
export async function recoverFromStaleBuild(): Promise<boolean> {
  if (!navigator.onLine || !('serviceWorker' in navigator) || staleBuildReloaded()) return false
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  if (!reg) return false
  try {
    sessionStorage.setItem(FLAG, '1')
  } catch {
    return false
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  try {
    await reg.update()
  } catch {
    return false
  }
  const worker = reg.installing
  if (worker) {
    await new Promise<void>((done) => {
      const check = () => worker.state !== 'installing' && done()
      worker.addEventListener('statechange', check)
      setTimeout(done, 20_000)
    })
  }
  if (reg.waiting) {
    // A worker that waits activates on this message; controllerchange then reloads the page.
    reg.waiting.postMessage({ type: 'SKIP_WAITING' })
    return true
  }
  // A worker built with skipWaiting + clientsClaim takes over by itself; controllerchange reloads.
  return worker?.state === 'activating' || worker?.state === 'activated'
}
