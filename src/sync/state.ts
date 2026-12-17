import { create } from 'zustand'
import { clearStaleBuildFlag, recoverFromStaleBuild } from './staleBuild'
import { SYNC_CONFIGURED, hasAuthCookie } from './config'

/**
 * Sync state for the UI. Lives in the main bundle and makes no requests: the engine (./engine.ts,
 * with Supabase) is imported only when the auth cookie is present.
 *
 * - hidden: the build has no Supabase settings
 * - signedOut: show only "Sign in to sync"
 * - starting / syncing / synced / offline: signed in and syncing
 * - stopped: signed in but sync is off (data deleted from the account, account scheduled for deletion)
 */
export type SyncStatus = 'hidden' | 'signedOut' | 'starting' | 'syncing' | 'synced' | 'offline' | 'error' | 'stopped'

export interface SyncState {
  status: SyncStatus
  email?: string
  /** why sync is off, when status is 'stopped' */
  stopped?: 'appDeleted' | 'accountDeleting'
  /** boards whose content is over the Storage limit */
  tooLarge: Record<string, true>
  /** boards on this device that belong to a different account than the signed-in one; not synced */
  otherAccount: Record<string, true>
  /** bumps per board when sync changed it locally, so an open board can reload */
  epochs: Record<string, number>
}

export const useSync = create<SyncState>(() => ({
  status: SYNC_CONFIGURED ? 'signedOut' : 'hidden',
  tooLarge: {},
  otherAccount: {},
  epochs: {},
}))

export const isSignedIn = (s: SyncStatus) => s !== 'hidden' && s !== 'signedOut'

type Engine = typeof import('./engine')
let engine: Promise<Engine> | null = null
let retrying = false

/**
 * Start sync if this device is signed in. Without the auth cookie it returns at once: no network.
 * The engine chunk is not precached, so opening the app offline makes the import fail; it is retried
 * when the browser comes back online, gains focus or becomes visible. On start the engine pushes every
 * board changed since the last successful sync (it compares against the `synced` table), so edits made
 * while it wasn't loaded are not lost.
 */
export function startSync() {
  if (!SYNC_CONFIGURED) return
  watchForRetry()
  if (engine || !hasAuthCookie()) return
  useSync.setState({ status: navigator.onLine ? 'starting' : 'offline' })
  const loading = import('./engine')
  engine = loading
  loading.then(
    (m) => {
      clearStaleBuildFlag()
      return m.start().catch(() => {
        if (engine === loading) engine = null
        useSync.setState({ status: navigator.onLine ? 'error' : 'offline' })
      })
    },
    async () => {
      // Never keep a rejected import around: the next online/focus event tries again. Online, it's
      // usually an old cached copy whose engine file a deploy replaced: reload into the new version.
      if (engine === loading) engine = null
      if (navigator.onLine && (await recoverFromStaleBuild())) return
      useSync.setState({ status: navigator.onLine ? 'error' : 'offline' })
    },
  )
}

/** Cheap listeners (a cookie check, no request) that start sync once it can: back online, focus, visible. */
function watchForRetry() {
  if (retrying || typeof window === 'undefined') return
  retrying = true
  let last = 0
  const retry = () => {
    if (engine || !navigator.onLine || !hasAuthCookie() || Date.now() - last < 15_000) return
    last = Date.now()
    startSync()
  }
  window.addEventListener('online', retry)
  window.addEventListener('focus', retry)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && retry())
}

export async function signOut() {
  if (!engine) return
  const m = await engine
  await m.signOut()
  engine = null
}

/** Sync wrote a board locally: open views of it reload. */
export function bumpEpoch(id: string) {
  useSync.setState((s) => ({ epochs: { ...s.epochs, [id]: (s.epochs[id] ?? 0) + 1 } }))
}

/** Signed out elsewhere (the cookie went away): stop sync, keep local data. */
export function resetEngine() {
  engine = null
}
