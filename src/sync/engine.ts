/**
 * The sync engine. Loaded with a dynamic import() only when the auth cookie is present, so Supabase
 * stays out of the main bundle and signed-out visitors never contact it. See CLAUDE.md, "Sync".
 *
 * Each cycle: check the account (app_states, profiles) → pull rows newer than the last pull → push
 * local changes. Boards are rows in `sync_items` (kind 'board'); their content is a JSON file in the
 * private `sync` bucket. Last writer wins per board on `updated_at`.
 */
import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { APP, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, cookieDomain, hasAuthCookie } from './config'
import { bumpEpoch, resetEngine, useSync } from './state'
import {
  BOARD_KIND,
  MAX_FILE_BYTES,
  contentPath,
  decideRemote,
  latestServerTime,
  otherAccountBoards,
  parseBoardRow,
  planPush,
  pullFrom,
  versionsToDelete,
  type BoardRow,
  type BoardRowData,
} from './merge'
import { db, docTimes, type SyncedBoard } from '../persistence/db'
import { onLocalChange } from '../persistence/changes'
import { useSaveStatus } from '../persistence/autosave'
import { makeThumbnail } from '../persistence/thumbnail'
import { describeBoard } from '../model/describe'
import { useBoard } from '../model/store'
import type { BoardDoc } from '../model/types'

const BUCKET = 'sync'
const PUSH_DELAY_MS = 2000
const PULL_EVERY_MS = 3 * 60_000
const PAGE = 200
const ROW_BATCH = 50

let client: SupabaseClient | null = null
let userId = ''
let registered = false
let running = false
let rerun = false
let timer: ReturnType<typeof setTimeout> | undefined
let retryMs = 0
let cleanups: (() => void)[] = []

const set = useSync.setState

export async function start() {
  client = createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: {
      domain: cookieDomain(),
      path: '/',
      sameSite: 'lax',
      secure: location.protocol === 'https:',
    },
  })
  const { data } = await client.auth.getSession()
  const session = data.session
  if (!session) return stopSignedOut()
  userId = session.user.id
  set({ email: session.user.email ?? undefined })
  await forUser(userId)

  const { data: sub } = client.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') stopSignedOut()
  })
  const onOnline = () => schedule(0)
  const onOffline = () => set({ status: 'offline' })
  let lastFocus = 0
  const onFocus = () => {
    if (!hasAuthCookie()) return stopSignedOut()
    if (Date.now() - lastFocus < 30_000) return
    lastFocus = Date.now()
    schedule(0)
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  window.addEventListener('focus', onFocus)
  const interval = setInterval(() => schedule(0), PULL_EVERY_MS)
  cleanups = [
    () => sub.subscription.unsubscribe(),
    onLocalChange(() => schedule(PUSH_DELAY_MS)),
    () => window.removeEventListener('online', onOnline),
    () => window.removeEventListener('offline', onOffline),
    () => window.removeEventListener('focus', onFocus),
    () => clearInterval(interval),
  ]
  await cycle()
}

/** Signs out of every praneeth-rdy app on this device. Local boards stay. */
export async function signOut() {
  try {
    await client?.auth.signOut({ scope: 'local' })
  } finally {
    stopSignedOut()
  }
}

function stopSignedOut() {
  for (const c of cleanups) c()
  cleanups = []
  clearTimeout(timer)
  client = null
  registered = false
  resetEngine()
  set({ status: 'signedOut', email: undefined, stopped: undefined, tooLarge: {}, otherAccount: {} })
}

const lastPulledKey = () => `lastPulled:${userId}`

/**
 * Boards belong to the account they were first synced with. Boards of another account that signed in
 * on this browser earlier stay here, marked, and are never pushed into this account. Boards that were
 * never synced merge into whichever account signs in.
 */
async function forUser(id: string) {
  const synced = await db.synced.toArray()
  const own = synced.filter((s) => s.userId === id && s.tooLargeAt !== undefined)
  set({
    tooLarge: Object.fromEntries(own.map((s) => [s.id, true as const])),
    otherAccount: Object.fromEntries([...otherAccountBoards(synced, id)].map((b) => [b, true as const])),
  })
}

/** Forget what this account has, so a restore resumes with a full merge of its boards. Ownership stays. */
async function forgetAccountState(id: string) {
  await db.transaction('rw', db.synced, db.syncMeta, async () => {
    await db.synced
      .filter((s) => s.userId === id)
      .modify((s) => {
        s.metaUpdatedAt = 0
        s.docUpdatedAt = 0
        delete s.tooLargeAt
      })
    await db.syncMeta.delete(`lastPulled:${id}`)
  })
}

function schedule(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void cycle(), ms)
}

async function cycle() {
  if (!client) return
  if (running) {
    rerun = true
    return
  }
  running = true
  try {
    if (!hasAuthCookie()) return stopSignedOut()
    if (!navigator.onLine) return void set({ status: 'offline' })
    set({ status: 'syncing' })
    if (!(await accountAllowsSync())) return
    const pulled = await pull()
    const pushed = await push()
    if (pulled || pushed || retryMs === 0) {
      await client?.from('app_states').update({ last_synced_at: new Date().toISOString() }).eq('app', APP)
    }
    retryMs = PUSH_DELAY_MS
    set({ status: 'synced', stopped: undefined })
  } catch {
    if (!client) return
    set({ status: navigator.onLine ? 'error' : 'offline' })
    retryMs = Math.min(Math.max(retryMs * 2, 15_000), 5 * 60_000)
    schedule(retryMs)
  } finally {
    running = false
    if (rerun && client) {
      rerun = false
      schedule(500)
    }
  }
}

/** Register this app on the account and stop if its data was deleted or the account is being deleted. */
async function accountAllowsSync(): Promise<boolean> {
  const c = client!
  const prof = await c.from('profiles').select('delete_after').eq('id', userId).maybeSingle()
  if (prof.error) throw prof.error
  if (prof.data?.delete_after) return stopSync('accountDeleting')
  let st = await c.from('app_states').select('deleted_at').eq('app', APP).maybeSingle()
  if (st.error) throw st.error
  if (!st.data || !registered) {
    // Insert only: a plain upsert would try to update columns this role can't write.
    const ins = await c.from('app_states').upsert({ app: APP }, { onConflict: 'user_id,app', ignoreDuplicates: true })
    if (ins.error) throw ins.error
    registered = true
    if (!st.data) {
      st = await c.from('app_states').select('deleted_at').eq('app', APP).maybeSingle()
      if (st.error) throw st.error
    }
  }
  if (st.data?.deleted_at) return stopSync('appDeleted')
  return true
}

/** Sync is off but the person is still signed in. Local data is untouched; a later restore resumes with a full merge. */
async function stopSync(why: 'appDeleted' | 'accountDeleting'): Promise<false> {
  await forgetAccountState(userId)
  set({ status: 'stopped', stopped: why, tooLarge: {} })
  return false
}

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------

async function pull(): Promise<boolean> {
  const c = client!
  const last = (await db.syncMeta.get(lastPulledKey()))?.value
  let cursor = pullFrom(last)
  let latest = last
  let changed = false
  for (;;) {
    let q = c.from('sync_items').select('id, deleted, updated_at, data, server_updated_at').eq('app', APP).eq('kind', BOARD_KIND)
    if (cursor) q = q.gt('server_updated_at', cursor)
    const { data, error } = await q.order('server_updated_at', { ascending: true }).limit(PAGE)
    if (error) throw error
    const rows = (data ?? []).map(parseBoardRow).filter((r): r is BoardRow => r !== null)
    for (const row of rows) if (await applyRow(row)) changed = true
    latest = latestServerTime(rows, latest)
    if (!data || data.length < PAGE) break
    cursor = (data[data.length - 1] as { server_updated_at: string }).server_updated_at
  }
  if (latest && latest !== last) await db.syncMeta.put({ key: lastPulledKey(), value: latest })
  return changed
}

/** True when the open board has edits that are not saved yet: its own push will win, so leave it alone. */
function openBoardBusy(id: string) {
  return useBoard.getState().boardId === id && (useSaveStatus.getState().status === 'saving' || useBoard.getState().editing !== null)
}

async function applyRow(row: BoardRow): Promise<boolean> {
  const id = row.id
  const [meta, doc, tombstone, owner] = await Promise.all([db.boards.get(id), db.docs.get(id), db.tombstones.get(id), db.synced.get(id)])
  // Never let one account's rows overwrite a board that belongs to another account.
  if (owner && owner.userId !== userId) return false
  const decision = decideRemote(row, { meta, docUpdatedAt: doc?.updatedAt, tombstone })
  if (decision.action === 'skip' || openBoardBusy(id)) return false

  if (decision.action === 'delete') {
    await db.transaction('rw', [db.boards, db.docs, db.tombstones, db.synced], async () => {
      await db.boards.delete(id)
      await db.docs.delete(id)
      await db.tombstones.put({ id, deletedAt: row.updated_at })
      await db.synced.put({ id, userId, metaUpdatedAt: row.updated_at, docUpdatedAt: 0 })
    })
    bumpEpoch(id)
    return true
  }

  const data = row.data as BoardRowData
  let nextDoc: BoardDoc | undefined
  let thumbnail = meta?.thumbnail
  let summary = meta?.summary
  if (decision.needFile) {
    const remote = await download(id, data.docUpdatedAt)
    if (!remote) return false
    nextDoc = {
      ...remote,
      id,
      viewport: doc?.viewport ?? remote.viewport ?? { x: 0, y: 0, zoom: 1 },
      updatedAt: data.docUpdatedAt,
    }
    thumbnail = await makeThumbnail(nextDoc)
    summary = describeBoard(nextDoc.order.map((eid) => nextDoc!.elements[eid]).filter(Boolean))
  }
  await db.transaction('rw', [db.boards, db.docs, db.tombstones, db.synced], async () => {
    await db.boards.put({ id, name: data.name, createdAt: data.createdAt, updatedAt: row.updated_at, thumbnail, summary })
    if (nextDoc) await db.docs.put(nextDoc)
    await db.tombstones.delete(id)
    await db.synced.put({ id, userId, metaUpdatedAt: row.updated_at, docUpdatedAt: data.docUpdatedAt })
  })
  bumpEpoch(id)
  return true
}

/** Download exactly the content version a row names. */
async function download(id: string, version: number): Promise<BoardDoc | null> {
  const { data, error } = await client!.storage.from(BUCKET).download(contentPath(userId, id, version))
  if (error) {
    // A missing file (a write still in flight elsewhere) is skipped; the next change brings it.
    if (/not.?found|404|400/i.test(`${(error as { status?: number }).status ?? ''} ${error.message}`)) return null
    throw error
  }
  try {
    const file = JSON.parse(await data.text()) as { doc?: BoardDoc }
    const d = file.doc
    if (!d || typeof d.elements !== 'object' || !Array.isArray(d.order)) return null
    return { ...d, settings: d.settings ?? { grid: 'dots', snap: false } }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

async function push(): Promise<boolean> {
  const c = client!
  const [boards, times, tombstones, syncedRows] = await Promise.all([db.boards.toArray(), docTimes(), db.tombstones.toArray(), db.synced.toArray()])
  const synced = new Map(syncedRows.map((s) => [s.id, s]))
  const items = planPush(boards, times, tombstones, synced, userId)
  if (!items.length) return false

  interface Pending {
    row: Record<string, unknown>
    record: SyncedBoard
    prev: number
    uploaded?: number
  }
  const pending: Pending[] = []
  const tooLarge = { ...useSync.getState().tooLarge }
  for (const item of items) {
    const prev = synced.get(item.id)?.docUpdatedAt ?? 0
    if (item.type === 'delete') {
      pending.push({
        row: { user_id: userId, app: APP, kind: BOARD_KIND, id: item.id, data: null, deleted: true, updated_at: item.deletedAt },
        record: { id: item.id, userId, metaUpdatedAt: item.deletedAt, docUpdatedAt: 0 },
        prev,
      })
      continue
    }
    const meta = await db.boards.get(item.id)
    if (!meta) continue
    let docUpdatedAt = prev
    let tooLargeAt = synced.get(item.id)?.tooLargeAt
    let uploaded: number | undefined
    if (item.needFile) {
      const doc = await db.docs.get(item.id)
      if (!doc) continue
      const version = doc.updatedAt ?? meta.updatedAt
      const { viewport: _viewport, ...content } = doc
      const body = new Blob([JSON.stringify({ type: 'vibeboard-board', version: 1, doc: content })], { type: 'application/json' })
      if (body.size > MAX_FILE_BYTES) {
        tooLargeAt = version
        tooLarge[item.id] = true
      } else {
        const up = await c.storage.from(BUCKET).upload(contentPath(userId, item.id, version), body, { contentType: 'application/json', upsert: true })
        if (up.error) throw up.error
        docUpdatedAt = uploaded = version
        tooLargeAt = undefined
        delete tooLarge[item.id]
      }
    }
    const data: BoardRowData = { name: meta.name, createdAt: meta.createdAt, docUpdatedAt, ...(tooLargeAt !== undefined ? { tooLarge: true } : {}) }
    pending.push({
      row: { user_id: userId, app: APP, kind: BOARD_KIND, id: item.id, data, deleted: false, updated_at: meta.updatedAt },
      record: { id: item.id, userId, metaUpdatedAt: meta.updatedAt, docUpdatedAt, ...(tooLargeAt !== undefined ? { tooLargeAt } : {}) },
      prev,
      uploaded,
    })
  }

  let accepted = 0
  for (let i = 0; i < pending.length; i += ROW_BATCH) {
    const batch = pending.slice(i, i + ROW_BATCH)
    // The server skips rows older than what it has; only the rows it returns were written.
    const { data, error } = await c
      .from('sync_items')
      .upsert(
        batch.map((p) => p.row),
        { onConflict: 'user_id,app,kind,id' },
      )
      .select('id')
    if (error) throw error
    const ok = new Set((data ?? []).map((r: { id: string }) => r.id))
    accepted += ok.size
    await db.synced.bulkPut(batch.filter((p) => ok.has(p.record.id)).map((p) => p.record))
    // Old versions go only after the row that replaced them is confirmed; a rejected upload is removed.
    const stale = batch.flatMap((p) =>
      versionsToDelete({ prev: p.prev, uploaded: p.uploaded, accepted: ok.has(p.record.id), deleted: p.row.deleted === true }).map((v) =>
        contentPath(userId, p.record.id, v),
      ),
    )
    if (stale.length) await c.storage.from(BUCKET).remove(stale).catch(() => {})
  }
  set({ tooLarge })
  return accepted > 0
}
