import { create } from 'zustand'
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

/** Start sync if this device is signed in. Without the auth cookie it returns at once: no network. */
export function startSync() {
  if (!SYNC_CONFIGURED || engine || !hasAuthCookie()) return
  useSync.setState({ status: 'starting' })
  engine = import('./engine')
  engine.then((m) => m.start()).catch(() => {
    engine = null
    useSync.setState({ status: 'error' })
  })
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
