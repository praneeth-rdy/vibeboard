import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearStaleBuildFlag, recoverFromStaleBuild } from '../src/sync/staleBuild'

// An old cached copy of the app asks for a sync engine file a later deploy removed. Recovery activates the
// new service worker (which reloads the page) and never tries twice in one tab session.
describe('stale build recovery', () => {
  let waiting: { postMessage: ReturnType<typeof vi.fn> } | null
  const update = vi.fn(async () => {})

  beforeEach(() => {
    sessionStorage.clear()
    waiting = { postMessage: vi.fn() }
    const reg = { update, installing: null, get waiting() { return waiting } }
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: async () => reg, addEventListener: vi.fn() },
    })
  })
  afterEach(() => {
    // @ts-expect-error test cleanup
    delete navigator.serviceWorker
    vi.restoreAllMocks()
  })

  it('activates the new version once, then not again in the same tab', async () => {
    expect(await recoverFromStaleBuild()).toBe(true)
    expect(update).toHaveBeenCalled()
    expect(waiting!.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(sessionStorage.getItem('vibeboard:stale-build-reload')).toBe('1')

    expect(await recoverFromStaleBuild()).toBe(false)
    expect(waiting!.postMessage).toHaveBeenCalledTimes(1)

    // After the engine starts the flag is cleared, so a later deploy can recover again.
    clearStaleBuildFlag()
    expect(await recoverFromStaleBuild()).toBe(true)
  })

  it('does nothing offline, or when no newer version is waiting', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(await recoverFromStaleBuild()).toBe(false)
    vi.restoreAllMocks()
    waiting = null
    expect(await recoverFromStaleBuild()).toBe(false)
  })

  it('counts a new version that takes over by itself (skipWaiting + clientsClaim)', async () => {
    waiting = null
    const worker = Object.assign(new EventTarget(), { state: 'installing' as ServiceWorkerState })
    const reg = { update: async () => {}, installing: worker, waiting: null }
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: async () => reg, addEventListener: vi.fn() },
    })
    const result = recoverFromStaleBuild()
    await new Promise((r) => setTimeout(r, 0))
    worker.state = 'activated'
    worker.dispatchEvent(new Event('statechange'))
    expect(await result).toBe(true)
  })
})
