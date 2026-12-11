import Dexie, { type Table } from 'dexie'
import type { BoardDoc, BoardMeta, Scene } from '../model/types'
import { uid } from '../model/factory'

class VibeDB extends Dexie {
  boards!: Table<BoardMeta, string>
  docs!: Table<BoardDoc, string>
  constructor() {
    super('vibeboard')
    this.version(1).stores({
      boards: 'id, updatedAt, name',
      docs: 'id',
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
    })
  })
  return id
}

export async function loadBoard(id: string) {
  const [meta, doc] = await Promise.all([db.boards.get(id), db.docs.get(id)])
  if (!meta || !doc) return null
  return { meta, doc }
}

export async function saveBoard(meta: Pick<BoardMeta, 'id' | 'name'> & { thumbnail?: string; summary?: string }, doc: BoardDoc) {
  await db.transaction('rw', db.boards, db.docs, async () => {
    const prev = await db.boards.get(meta.id)
    await db.boards.put({
      id: meta.id,
      name: meta.name,
      createdAt: prev?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      thumbnail: meta.thumbnail ?? prev?.thumbnail,
      summary: meta.summary ?? prev?.summary,
    })
    await db.docs.put(doc)
  })
}

export async function renameBoard(id: string, name: string) {
  await db.boards.update(id, { name, updatedAt: Date.now() })
}

export async function deleteBoard(id: string) {
  await db.transaction('rw', db.boards, db.docs, async () => {
    await db.boards.delete(id)
    await db.docs.delete(id)
  })
}

export async function duplicateBoard(id: string) {
  const b = await loadBoard(id)
  if (!b) return
  const nid = await createBoard(b.meta.name + ' (copy)', { elements: b.doc.elements, order: b.doc.order })
  await db.boards.update(nid, { thumbnail: b.meta.thumbnail })
  return nid
}
