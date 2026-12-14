import Dexie, { type Table } from 'dexie'
import type { BoardDoc, BoardMeta, BoardTombstone, Scene, Viewport } from '../model/types'
import { uid } from '../model/factory'
import { emitLocalChange } from './changes'

/** What this device last pushed to (or pulled from) the signed-in account for a board. Used only by sync. */
export interface SyncedBoard {
  id: string
  /** the account this board belongs to; it is never pushed into another account */
  userId: string
  /** board.updatedAt (or tombstone deletedAt) as last synced: the sync_items row's updated_at */
  metaUpdatedAt: number
  /** content version the account has: file `<uid>/vibeboard/<id>/<docUpdatedAt>.json` (0 = none) */
  docUpdatedAt: number
  /** doc.updatedAt of a version that was over the Storage limit and was not uploaded */
  tooLargeAt?: number
}

/** Key/value bookkeeping for sync: `lastPulled:<userId>` per account. */
export interface SyncMetaRow {
  key: string
  value: string
}

export class VibeDB extends Dexie {
  boards!: Table<BoardMeta, string>
  docs!: Table<BoardDoc, string>
  tombstones!: Table<BoardTombstone, string>
  synced!: Table<SyncedBoard, string>
  syncMeta!: Table<SyncMetaRow, string>
  constructor(name = 'vibeboard') {
    super(name)
    this.version(1).stores({
      boards: 'id, updatedAt, name',
      docs: 'id',
    })
    // v2: docs get `updatedAt` (content edit time); deletes leave a tombstone; sync bookkeeping tables.
    // Existing boards are kept as they are; only missing timestamps are filled in.
    this.version(2)
      .stores({
        boards: 'id, updatedAt, name',
        docs: 'id, updatedAt',
        tombstones: 'id',
        synced: 'id',
        syncMeta: 'key',
      })
      .upgrade(async (tx) => {
        const now = Date.now()
        const metaTimes = new Map<string, number>()
        await tx
          .table<BoardMeta, string>('boards')
          .toCollection()
          .modify((b) => {
            if (typeof b.createdAt !== 'number') b.createdAt = now
            if (typeof b.updatedAt !== 'number') b.updatedAt = b.createdAt
            metaTimes.set(b.id, b.updatedAt)
          })
        await tx
          .table<BoardDoc, string>('docs')
          .toCollection()
          .modify((d) => {
            if (typeof d.updatedAt !== 'number') d.updatedAt = metaTimes.get(d.id) ?? now
          })
      })
  }
}

export const db = new VibeDB()

export async function listBoards(): Promise<BoardMeta[]> {
  return db.boards.orderBy('updatedAt').reverse().toArray()
}

export async function createBoard(name = 'Untitled board', scene?: Scene): Promise<string> {
  const id = uid()
  const now = Date.now()
  await db.transaction('rw', db.boards, db.docs, async () => {
    await db.boards.put({ id, name, createdAt: now, updatedAt: now })
    await db.docs.put({
      id,
      elements: scene?.elements ?? {},
      order: scene?.order ?? [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: { grid: 'dots', snap: false },
      updatedAt: now,
    })
  })
  emitLocalChange(id)
  return id
}

export async function loadBoard(id: string) {
  const [meta, doc] = await Promise.all([db.boards.get(id), db.docs.get(id)])
  if (!meta || !doc) return null
  return { meta, doc }
}

/**
 * A new edit stamp, strictly greater than the board's previous ones. Sync applies only strictly newer
 * stamps (and content files are named by stamp), so an edit or delete in the same millisecond as the
 * last one, or after a synced stamp from a device whose clock runs ahead, must still move forward.
 */
export function nextStamp(...prev: (number | undefined)[]): number {
  return Math.max(Date.now(), ...prev.map((p) => (typeof p === 'number' && Number.isFinite(p) ? p + 1 : -Infinity)))
}

/** Save an edit to the board's content (elements, order, settings or name). Bumps both timestamps. */
export async function saveBoard(meta: Pick<BoardMeta, 'id' | 'name'> & { summary?: string }, doc: BoardDoc) {
  await db.transaction('rw', db.boards, db.docs, async () => {
    const prev = await db.boards.get(meta.id)
    const prevDoc = await db.docs.get(meta.id)
    const now = nextStamp(prev?.updatedAt, prevDoc?.updatedAt)
    await db.boards.put({
      id: meta.id,
      name: meta.name,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      thumbnail: prev?.thumbnail,
      summary: meta.summary ?? prev?.summary,
    })
    await db.docs.put({ ...doc, updatedAt: now })
  })
  emitLocalChange(meta.id)
}

/** Remember where the board was viewed. Not an edit: timestamps stay, nothing syncs. */
export async function saveViewport(id: string, viewport: Viewport) {
  await db.docs.update(id, { viewport })
}

/** Store a derived preview. Not an edit: timestamps stay, nothing syncs (each device renders its own). */
export async function saveThumbnail(id: string, thumbnail: string | undefined) {
  await db.boards.update(id, { thumbnail })
}

export async function renameBoard(id: string, name: string) {
  await db.transaction('rw', db.boards, async () => {
    const prev = await db.boards.get(id)
    if (prev) await db.boards.update(id, { name, updatedAt: nextStamp(prev.updatedAt) })
  })
  emitLocalChange(id)
}

export async function deleteBoard(id: string) {
  await db.transaction('rw', db.boards, db.docs, db.tombstones, async () => {
    const [prev, prevDoc, prevTomb] = await Promise.all([db.boards.get(id), db.docs.get(id), db.tombstones.get(id)])
    await db.boards.delete(id)
    await db.docs.delete(id)
    await db.tombstones.put({ id, deletedAt: nextStamp(prev?.updatedAt, prevDoc?.updatedAt, prevTomb?.deletedAt) })
  })
  emitLocalChange(id)
}

/** Content edit times of every board, read from the index without loading the (possibly large) docs. */
export async function docTimes(): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  await db.docs.orderBy('updatedAt').eachKey((key, cursor) => {
    out.set(cursor.primaryKey as string, key as number)
  })
  return out
}

export async function duplicateBoard(id: string) {
  const b = await loadBoard(id)
  if (!b) return
  const nid = await createBoard(b.meta.name + ' (copy)', { elements: b.doc.elements, order: b.doc.order })
  await saveThumbnail(nid, b.meta.thumbnail)
  return nid
}
