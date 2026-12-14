import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VibeDB, db, nextStamp, createBoard, deleteBoard, docTimes, renameBoard, saveBoard, saveThumbnail, saveViewport } from '../src/persistence/db'
import { onLocalChange } from '../src/persistence/changes'

describe('Dexie upgrade to v2', () => {
  it('keeps existing boards and fills in missing timestamps', async () => {
    const name = 'vibeboard-upgrade-test'
    const v1 = new Dexie(name)
    v1.version(1).stores({ boards: 'id, updatedAt, name', docs: 'id' })
    await v1.open()
    await v1.table('boards').bulkPut([
      { id: 'a', name: 'Alpha', createdAt: 100, updatedAt: 500, thumbnail: 'data:x' },
      { id: 'b', name: 'Beta', createdAt: 200 },
    ])
    const scene = { elements: { e1: { id: 'e1' } }, order: ['e1'], viewport: { x: 1, y: 2, zoom: 3 }, settings: { grid: 'dots', snap: false } }
    await v1.table('docs').bulkPut([
      { id: 'a', ...scene },
      { id: 'b', ...scene },
    ])
    v1.close()

    const v2 = new VibeDB(name)
    await v2.open()
    expect(v2.verno).toBe(2)
    const a = await v2.boards.get('a')
    expect(a).toEqual({ id: 'a', name: 'Alpha', createdAt: 100, updatedAt: 500, thumbnail: 'data:x' })
    expect((await v2.boards.get('b'))?.updatedAt).toBe(200)
    const docA = await v2.docs.get('a')
    expect(docA).toEqual({ id: 'a', ...scene, updatedAt: 500 })
    expect((await v2.docs.get('b'))?.updatedAt).toBe(200)
    expect(await v2.tombstones.count()).toBe(0)
    v2.close()
    await Dexie.delete(name)
  })
})

describe('board writes', () => {
  afterEach(async () => {
    await Promise.all([db.boards.clear(), db.docs.clear(), db.tombstones.clear()])
  })

  it('deletes leave a tombstone and notify sync', async () => {
    const seen: string[] = []
    const off = onLocalChange((id) => seen.push(id))
    const id = await createBoard('One')
    await deleteBoard(id)
    off()
    expect(await db.boards.get(id)).toBeUndefined()
    expect(await db.docs.get(id)).toBeUndefined()
    expect((await db.tombstones.get(id))?.deletedAt).toBeGreaterThan(0)
    expect(seen).toEqual([id, id])
  })

  it('content edits bump both timestamps; viewport and thumbnail writes do not', async () => {
    const id = await createBoard('One')
    const before = (await db.boards.get(id))!
    const doc = (await db.docs.get(id))!
    expect(doc.updatedAt).toBe(before.updatedAt)

    const seen: string[] = []
    const off = onLocalChange((x) => seen.push(x))
    await new Promise((r) => setTimeout(r, 5))
    await saveViewport(id, { x: 9, y: 9, zoom: 2 })
    await saveThumbnail(id, 'data:thumb')
    expect((await db.boards.get(id))!.updatedAt).toBe(before.updatedAt)
    expect((await db.docs.get(id))!.updatedAt).toBe(doc.updatedAt)
    expect((await db.docs.get(id))!.viewport).toEqual({ x: 9, y: 9, zoom: 2 })
    expect(seen).toEqual([])

    await renameBoard(id, 'Two')
    const renamed = (await db.boards.get(id))!
    expect(renamed.updatedAt).toBeGreaterThan(before.updatedAt)
    expect((await db.docs.get(id))!.updatedAt).toBe(doc.updatedAt)

    await new Promise((r) => setTimeout(r, 5))
    await saveBoard({ id, name: 'Two' }, { ...doc, order: [] })
    const saved = (await db.boards.get(id))!
    expect(saved.updatedAt).toBeGreaterThan(renamed.updatedAt)
    expect(saved.thumbnail).toBe('data:thumb')
    expect((await db.docs.get(id))!.updatedAt).toBe(saved.updatedAt)
    expect((await docTimes()).get(id)).toBe(saved.updatedAt)
    off()
    expect(seen).toEqual([id, id])
  })
})

describe('sync catch-up', () => {
  afterEach(async () => {
    await Promise.all([db.boards.clear(), db.docs.clear(), db.tombstones.clear(), db.synced.clear()])
  })

  it('pushes edits made while the engine was not loaded when it starts', async () => {
    const { pendingPushes } = await import('../src/sync/pending')
    // Synced earlier: a and b are on the account.
    const a = await createBoard('A')
    const b = await createBoard('B')
    const c = await createBoard('C')
    for (const id of [a, b, c]) {
      const m = (await db.boards.get(id))!
      const d = (await db.docs.get(id))!
      await db.synced.put({ id, userId: 'u1', metaUpdatedAt: m.updatedAt, docUpdatedAt: d.updatedAt! })
    }
    expect((await pendingPushes('u1')).items).toEqual([])

    // Then, with no engine listening (offline start): edit a, rename b, delete c, create d.
    await new Promise((r) => setTimeout(r, 5))
    const doc = (await db.docs.get(a))!
    await saveBoard({ id: a, name: 'A' }, { ...doc, order: [] })
    await renameBoard(b, 'B2')
    await deleteBoard(c)
    const d = await createBoard('D')

    const { items } = await pendingPushes('u1')
    const deletedAt = (await db.tombstones.get(c))!.deletedAt
    expect(items).toHaveLength(4)
    expect(items).toEqual(
      expect.arrayContaining([
        { type: 'board', id: a, needFile: true },
        { type: 'board', id: b, needFile: false },
        { type: 'board', id: d, needFile: true },
        { type: 'delete', id: c, deletedAt },
      ]),
    )
  })
})

describe('edit stamps always move forward', () => {
  afterEach(async () => {
    vi.useRealTimers()
    await Promise.all([db.boards.clear(), db.docs.clear(), db.tombstones.clear()])
  })

  it('nextStamp is strictly greater than every previous stamp', () => {
    vi.useFakeTimers({ now: 1000, toFake: ['Date'] })
    expect(nextStamp()).toBe(1000)
    expect(nextStamp(999)).toBe(1000)
    expect(nextStamp(1000)).toBe(1001)
    expect(nextStamp(5000, undefined, 1200)).toBe(5001)
  })

  it('a rename, edit and delete in the same millisecond as the last edit still get newer stamps', async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
    const id = await createBoard('One')
    const created = (await db.boards.get(id))!.updatedAt
    expect(created).toBe(1_000_000)

    await renameBoard(id, 'Two')
    const renamed = (await db.boards.get(id))!.updatedAt
    expect(renamed).toBeGreaterThan(created)

    const doc = (await db.docs.get(id))!
    await saveBoard({ id, name: 'Two' }, { ...doc, order: [] })
    const edited = (await db.boards.get(id))!.updatedAt
    const docStamp = (await db.docs.get(id))!.updatedAt!
    expect(edited).toBeGreaterThan(renamed)
    // The content version (and its file name) differs from the previous one.
    expect(docStamp).toBeGreaterThan(doc.updatedAt!)

    await deleteBoard(id)
    expect((await db.tombstones.get(id))!.deletedAt).toBeGreaterThan(edited)
  })

  it('edits after a synced stamp from a clock that runs ahead still count as newer', async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
    const id = await createBoard('One')
    await db.boards.update(id, { updatedAt: 9_000_000 })
    await renameBoard(id, 'Later')
    expect((await db.boards.get(id))!.updatedAt).toBe(9_000_001)
  })
})
