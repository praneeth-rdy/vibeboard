/**
 * Pure sync decisions: what to push, and whether a pulled row should replace the local copy.
 * No Dexie, no Supabase, no DOM, so it is unit-tested directly (tests/sync-merge.test.ts).
 *
 * Model: each board is one `sync_items` row (kind 'board', id = board id) whose `updated_at` is the
 * board's `updatedAt` (or the tombstone's `deletedAt`), plus a versioned Storage file with the board's
 * content at `<uid>/vibeboard/<boardId>/<docUpdatedAt>.json`. The row names the exact version, so a
 * row is never paired with another device's file. Last writer wins on `updated_at`, per board.
 *
 * Each board belongs to the account it was first synced with (`SyncedState.userId`). Boards that
 * belong to another account are never pushed into, or overwritten from, the signed-in one.
 */

export const BOARD_KIND = 'board'

/** `sync_items.data` for kind 'board'. Thumbnails and summaries are not synced: each device derives its own. */
export interface BoardRowData {
  name: string
  createdAt: number
  /** content version: the Storage file is `<uid>/vibeboard/<id>/<docUpdatedAt>.json` (0 = none) */
  docUpdatedAt: number
  /** the content was over the Storage limit and was never uploaded at this version */
  tooLarge?: boolean
}

export interface BoardRow {
  id: string
  deleted: boolean
  updated_at: number
  data: BoardRowData | null
  server_updated_at: string
}

export interface SyncedState {
  /** the account this board belongs to */
  userId: string
  metaUpdatedAt: number
  /** content version the account has */
  docUpdatedAt: number
  /** content version that was over the Storage limit, so it was not uploaded */
  tooLargeAt?: number
}

export interface LocalBoard {
  meta?: { updatedAt: number }
  docUpdatedAt?: number
  tombstone?: { deletedAt: number }
  /** the account this board belongs to on this device (from the `synced` table); none = local only */
  ownerId?: string
}

/** True when the board belongs to an account other than the signed-in one: it must not be pushed, overwritten or deleted. */
export const ownedByOther = (ownerId: string | undefined, userId: string) => ownerId !== undefined && ownerId !== userId

export type RemoteDecision =
  | { action: 'skip' }
  | { action: 'delete' }
  /** write the row's metadata; download the content file first when `needFile` */
  | { action: 'apply'; needFile: boolean }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Validate a row from the server; anything malformed is ignored rather than trusted. */
export function parseBoardRow(r: unknown): BoardRow | null {
  if (!r || typeof r !== 'object') return null
  const o = r as Record<string, unknown>
  if (typeof o.id !== 'string' || !o.id || o.id.length > 64) return null
  if (typeof o.server_updated_at !== 'string') return null
  const updated = typeof o.updated_at === 'string' ? Number(o.updated_at) : o.updated_at
  if (!isNum(updated)) return null
  const deleted = o.deleted === true
  let data: BoardRowData | null = null
  if (!deleted) {
    const d = o.data as Record<string, unknown> | null
    if (!d || typeof d !== 'object' || typeof d.name !== 'string' || !isNum(d.createdAt) || !isNum(d.docUpdatedAt)) return null
    data = { name: d.name, createdAt: d.createdAt, docUpdatedAt: d.docUpdatedAt, ...(d.tooLarge === true ? { tooLarge: true } : {}) }
  }
  return { id: o.id, deleted, updated_at: updated, data, server_updated_at: o.server_updated_at }
}

/** The newest local change to this board: its last edit, or its deletion. */
export function localTime(local: LocalBoard): number {
  return Math.max(local.meta?.updatedAt ?? -Infinity, local.tombstone?.deletedAt ?? -Infinity)
}

/** Should a pulled row replace what this device has? Only when it is strictly newer. */
export function decideRemote(row: BoardRow, local: LocalBoard, userId: string): RemoteDecision {
  if (ownedByOther(local.ownerId, userId)) return { action: 'skip' }
  if (row.updated_at <= localTime(local)) return { action: 'skip' }
  if (row.deleted) return { action: 'delete' }
  if (!row.data) return { action: 'skip' }
  const hasDoc = local.meta !== undefined && local.docUpdatedAt !== undefined
  const needFile = !hasDoc || row.data.docUpdatedAt > (local.docUpdatedAt ?? -Infinity)
  if (needFile && row.data.tooLarge) {
    // The content never reached the account. Rename what we have; never create an empty board.
    return hasDoc ? { action: 'apply', needFile: false } : { action: 'skip' }
  }
  return { action: 'apply', needFile }
}

export type PushItem = { type: 'board'; id: string; needFile: boolean } | { type: 'delete'; id: string; deletedAt: number }

/** Local changes the account doesn't have yet, judged against what this device last synced. */
export function planPush(
  boards: { id: string; updatedAt: number }[],
  docTimes: Map<string, number>,
  tombstones: { id: string; deletedAt: number }[],
  synced: Map<string, SyncedState>,
  userId: string,
): PushItem[] {
  const out: PushItem[] = []
  for (const b of boards) {
    const s = synced.get(b.id)
    if (ownedByOther(s?.userId, userId)) continue
    const doc = docTimes.get(b.id) ?? b.updatedAt
    if (!s) {
      out.push({ type: 'board', id: b.id, needFile: true })
      continue
    }
    // A content version that was too large counts as handled until the content changes again.
    const docKnown = Math.max(s.docUpdatedAt, s.tooLargeAt ?? -Infinity)
    const needFile = doc > docKnown
    if (b.updatedAt > s.metaUpdatedAt || needFile) out.push({ type: 'board', id: b.id, needFile })
  }
  for (const t of tombstones) {
    const s = synced.get(t.id)
    if (ownedByOther(s?.userId, userId)) continue
    if (s && t.deletedAt <= s.metaUpdatedAt) continue
    out.push({ type: 'delete', id: t.id, deletedAt: t.deletedAt })
  }
  return out
}

/** Rows commit a moment after `server_updated_at` is stamped, so pulls overlap the last one a little. */
export const PULL_OVERLAP_MS = 60_000

export function pullFrom(lastPulled: string | undefined): string | undefined {
  if (!lastPulled) return undefined
  const t = Date.parse(lastPulled)
  return Number.isNaN(t) ? undefined : new Date(t - PULL_OVERLAP_MS).toISOString()
}

export function latestServerTime(rows: { server_updated_at: string }[], prev: string | undefined): string | undefined {
  let best = prev
  let bestT = prev ? Date.parse(prev) : -Infinity
  for (const r of rows) {
    const t = Date.parse(r.server_updated_at)
    if (t > bestT) {
      bestT = t
      best = r.server_updated_at
    }
  }
  return best
}

/** Storage limit of the `sync` bucket. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024

/** Storage RLS checks folder[1] = uid and folder[2] = app, so the path must start `<uid>/vibeboard/`. */
export const contentPath = (userId: string, boardId: string, version: number) => `${userId}/vibeboard/${boardId}/${version}.json`

/** Board ids on this device that belong to an account other than `userId`. */
export function otherAccountBoards(synced: { id: string; userId: string }[], userId: string): Set<string> {
  return new Set(synced.filter((s) => s.userId !== userId).map((s) => s.id))
}

/**
 * Which content versions to remove after a row upsert. Only once the server has accepted our row is
 * the version it replaced unreferenced; if the row was rejected (a newer edit won), our fresh upload
 * is the orphan instead.
 */
export function versionsToDelete(o: { prev: number; uploaded?: number; accepted: boolean; deleted: boolean }): number[] {
  if (o.accepted) {
    if (o.deleted) return o.prev > 0 ? [o.prev] : []
    return o.uploaded !== undefined && o.prev > 0 && o.prev !== o.uploaded ? [o.prev] : []
  }
  return o.uploaded !== undefined && o.uploaded !== o.prev ? [o.uploaded] : []
}
