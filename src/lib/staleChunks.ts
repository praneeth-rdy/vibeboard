// New versions take over as soon as they're installed (skipWaiting + clientsClaim in vite.config.ts), so a page
// that was already open can be running the previous version, whose lazily loaded files a deploy removed. When
// one of them fails to load while online, reload once into the new version instead of breaking. Offline, a
// failed import is expected (the sync engine isn't cached) and is left to its own retry. A per-tab flag stops
// it from ever looping; it clears once the page has run for a while.
const FLAG = 'vibeboard:stale-chunk-reload'

export function shouldReloadForStaleChunk(online: boolean, storage: Pick<Storage, 'getItem' | 'setItem'>): boolean {
  if (!online) return false
  try {
    if (storage.getItem(FLAG) === '1') return false
    storage.setItem(FLAG, '1')
    return true
  } catch {
    return false
  }
}

export function reloadOnStaleChunks() {
  window.addEventListener('vite:preloadError', (event) => {
    if (!shouldReloadForStaleChunk(navigator.onLine, sessionStorage)) return
    event.preventDefault()
    location.reload()
  })
  setTimeout(() => {
    try {
      sessionStorage.removeItem(FLAG)
    } catch {
      /* storage unavailable */
    }
  }, 30_000)
}
