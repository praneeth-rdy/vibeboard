import { describe, expect, it } from 'vitest'
import { contentPath, decideRemote, ownedByOther, latestServerTime, otherAccountBoards, parseBoardRow, planPush, pullFrom, versionsToDelete, type BoardRow } from '../src/sync/merge'

const row = (over: Partial<BoardRow> = {}): BoardRow => ({
  id: 'b1',
  deleted: false,
  updated_at: 200,
  data: { name: 'Remote', createdAt: 1, docUpdatedAt: 150 },
  server_updated_at: '2026-12-14T10:00:00.000000+00:00',
  ...over,
})

describe('decideRemote', () => {
  it('creates a board this device does not have, with its content', () => {
    expect(decideRemote(row(), {}, 'u1')).toEqual({ action: 'apply', needFile: true })
  })

  it('skips rows that are not newer than the local copy (last writer wins, echoes ignored)', () => {
    expect(decideRemote(row({ updated_at: 200 }), { meta: { updatedAt: 200 }, docUpdatedAt: 150 }, 'u1')).toEqual({ action: 'skip' })
    expect(decideRemote(row({ updated_at: 100 }), { meta: { updatedAt: 200 }, docUpdatedAt: 150 }, 'u1')).toEqual({ action: 'skip' })
  })

  it('applies a newer rename without downloading unchanged content', () => {
    expect(decideRemote(row(), { meta: { updatedAt: 160 }, docUpdatedAt: 150 }, 'u1')).toEqual({ action: 'apply', needFile: false })
  })

  it('downloads content when the remote content is newer', () => {
    expect(decideRemote(row(), { meta: { updatedAt: 120 }, docUpdatedAt: 120 }, 'u1')).toEqual({ action: 'apply', needFile: true })
  })

  it('applies a newer remote delete, and ignores an older one', () => {
    expect(decideRemote(row({ deleted: true, data: null, updated_at: 300 }), { meta: { updatedAt: 200 }, docUpdatedAt: 200 }, 'u1')).toEqual({ action: 'delete' })
    expect(decideRemote(row({ deleted: true, data: null, updated_at: 100 }), { meta: { updatedAt: 200 }, docUpdatedAt: 200 }, 'u1')).toEqual({ action: 'skip' })
  })

  it('keeps a local delete over an older remote edit, but a newer edit brings the board back', () => {
    expect(decideRemote(row({ updated_at: 200 }), { tombstone: { deletedAt: 250 } }, 'u1')).toEqual({ action: 'skip' })
    expect(decideRemote(row({ updated_at: 300 }), { tombstone: { deletedAt: 250 } }, 'u1')).toEqual({ action: 'apply', needFile: true })
  })

  it('never creates an empty board from a row whose content was too large to upload', () => {
    const big = row({ data: { name: 'Big', createdAt: 1, docUpdatedAt: 0, tooLarge: true } })
    expect(decideRemote(big, {}, 'u1')).toEqual({ action: 'skip' })
    expect(decideRemote(big, { meta: { updatedAt: 100 }, docUpdatedAt: 100 }, 'u1')).toEqual({ action: 'apply', needFile: false })
  })
})

describe('planPush', () => {
  const boards = [
    { id: 'new', updatedAt: 10 },
    { id: 'same', updatedAt: 20 },
    { id: 'renamed', updatedAt: 30 },
    { id: 'edited', updatedAt: 40 },
  ]
  const docs = new Map([
    ['new', 10],
    ['same', 20],
    ['renamed', 5],
    ['edited', 40],
  ])
  const synced = new Map([
    ['same', { userId: 'u1', metaUpdatedAt: 20, docUpdatedAt: 20 }],
    ['renamed', { userId: 'u1', metaUpdatedAt: 25, docUpdatedAt: 5 }],
    ['edited', { userId: 'u1', metaUpdatedAt: 35, docUpdatedAt: 35 }],
    ['gone', { userId: 'u1', metaUpdatedAt: 50, docUpdatedAt: 50 }],
  ])

  it('pushes new and changed boards, uploading content only when it changed', () => {
    expect(planPush(boards, docs, [], synced, 'u1')).toEqual([
      { type: 'board', id: 'new', needFile: true },
      { type: 'board', id: 'renamed', needFile: false },
      { type: 'board', id: 'edited', needFile: true },
    ])
  })

  it('pushes deletes newer than what was synced, as tombstones', () => {
    expect(planPush([], new Map(), [{ id: 'gone', deletedAt: 60 }, { id: 'old', deletedAt: 1 }], synced, 'u1')).toEqual([
      { type: 'delete', id: 'gone', deletedAt: 60 },
      { type: 'delete', id: 'old', deletedAt: 1 },
    ])
    expect(planPush([], new Map(), [{ id: 'gone', deletedAt: 50 }], synced, 'u1')).toEqual([])
  })

  it('pushes local content that is newer than the account even when a remote rename won the row', () => {
    const s = new Map([['b', { userId: 'u1', metaUpdatedAt: 100, docUpdatedAt: 50 }]])
    expect(planPush([{ id: 'b', updatedAt: 100 }], new Map([['b', 80]]), [], s, 'u1')).toEqual([{ type: 'board', id: 'b', needFile: true }])
  })

  it('does not retry a too-large version until the content changes again', () => {
    const s = new Map([['b', { userId: 'u1', metaUpdatedAt: 100, docUpdatedAt: 0, tooLargeAt: 100 }]])
    expect(planPush([{ id: 'b', updatedAt: 100 }], new Map([['b', 100]]), [], s, 'u1')).toEqual([])
    expect(planPush([{ id: 'b', updatedAt: 120 }], new Map([['b', 120]]), [], s, 'u1')).toEqual([{ type: 'board', id: 'b', needFile: true }])
  })
})

describe('rows and pull cursor', () => {
  it('parses valid rows (bigint updated_at may arrive as a string) and rejects malformed ones', () => {
    expect(parseBoardRow({ ...row(), updated_at: '200' })).toEqual(row())
    expect(parseBoardRow({ id: 'x', deleted: true, data: null, updated_at: 5, server_updated_at: 't' })).toEqual({ id: 'x', deleted: true, data: null, updated_at: 5, server_updated_at: 't' })
    expect(parseBoardRow({ ...row(), data: { name: 1 } })).toBeNull()
    expect(parseBoardRow({ ...row(), id: '' })).toBeNull()
    expect(parseBoardRow(null)).toBeNull()
  })

  it('overlaps pulls by a minute and tracks the newest server time', () => {
    expect(pullFrom(undefined)).toBeUndefined()
    expect(pullFrom('2026-12-14T10:01:00.000Z')).toBe('2026-12-14T10:00:00.000Z')
    const rows = [{ server_updated_at: '2026-12-14T10:00:00.5+00:00' }, { server_updated_at: '2026-12-14T09:00:00+00:00' }]
    expect(latestServerTime(rows, '2026-12-14T08:00:00Z')).toBe('2026-12-14T10:00:00.5+00:00')
    expect(latestServerTime([], 'x')).toBe('x')
  })

  it('stores each content version at <uid>/vibeboard/<boardId>/<version>.json (folder[1] = uid, folder[2] = app)', () => {
    const path = contentPath('u1', 'b1', 1734170000123)
    expect(path).toBe('u1/vibeboard/b1/1734170000123.json')
    const folders = path.split('/').slice(0, -1)
    expect(folders[0]).toBe('u1')
    expect(folders[1]).toBe('vibeboard')
  })
})

describe('account switching', () => {
  // u1 synced a and b on this browser; u2 signs in. c was never synced; d was created after.
  const synced = new Map([
    ['a', { userId: 'u1', metaUpdatedAt: 10, docUpdatedAt: 10 }],
    ['b', { userId: 'u1', metaUpdatedAt: 20, docUpdatedAt: 20 }],
  ])
  const boards = [
    { id: 'a', updatedAt: 10 },
    { id: 'b', updatedAt: 99 },
    { id: 'c', updatedAt: 30 },
  ]

  it('never pushes boards of a previous account into the new one, even when edited', () => {
    expect(planPush(boards, new Map(), [], synced, 'u2')).toEqual([{ type: 'board', id: 'c', needFile: true }])
  })

  it('never pushes deletes of a previous account\'s boards into the new one', () => {
    expect(planPush([], new Map(), [{ id: 'a', deletedAt: 50 }, { id: 'x', deletedAt: 50 }], synced, 'u2')).toEqual([{ type: 'delete', id: 'x', deletedAt: 50 }])
  })

  it('pushes them again, edits included, when their own account signs back in', () => {
    expect(planPush(boards, new Map(), [], synced, 'u1')).toEqual([
      { type: 'board', id: 'b', needFile: true },
      { type: 'board', id: 'c', needFile: true },
    ])
  })

  it('lists the other account\'s boards so the UI can mark them', () => {
    const rows = [...synced].map(([id, s]) => ({ id, ...s })).concat([{ id: 'c', userId: 'u2', metaUpdatedAt: 30, docUpdatedAt: 30 }])
    expect([...otherAccountBoards(rows, 'u2')].sort()).toEqual(['a', 'b'])
    expect([...otherAccountBoards(rows, 'u1')]).toEqual(['c'])
  })
})

describe('content versions after a push', () => {
  it('removes the replaced version only once the newer row is accepted', () => {
    expect(versionsToDelete({ prev: 100, uploaded: 200, accepted: true, deleted: false })).toEqual([100])
    expect(versionsToDelete({ prev: 0, uploaded: 200, accepted: true, deleted: false })).toEqual([])
    expect(versionsToDelete({ prev: 200, uploaded: 200, accepted: true, deleted: false })).toEqual([])
  })

  it('keeps the current version when only the metadata changed', () => {
    expect(versionsToDelete({ prev: 100, accepted: true, deleted: false })).toEqual([])
  })

  it('removes our fresh upload, never the other device\'s version, when our row loses', () => {
    expect(versionsToDelete({ prev: 100, uploaded: 200, accepted: false, deleted: false })).toEqual([200])
    expect(versionsToDelete({ prev: 100, accepted: false, deleted: false })).toEqual([])
  })

  it('removes the last version after an accepted delete, and nothing after a rejected one', () => {
    expect(versionsToDelete({ prev: 100, accepted: true, deleted: true })).toEqual([100])
    expect(versionsToDelete({ prev: 100, accepted: false, deleted: true })).toEqual([])
  })

  it('a row always names the version it was written with, so pulls download that exact file', () => {
    const r = parseBoardRow({ id: 'b1', deleted: false, updated_at: 300, data: { name: 'n', createdAt: 1, docUpdatedAt: 250 }, server_updated_at: 't' })!
    expect(contentPath('u1', r.id, r.data!.docUpdatedAt)).toBe('u1/vibeboard/b1/250.json')
  })
})

describe('ownership guard', () => {
  it('only boards of another account are guarded; local-only boards belong to whoever signs in', () => {
    expect(ownedByOther('a', 'b')).toBe(true)
    expect(ownedByOther('a', 'a')).toBe(false)
    expect(ownedByOther(undefined, 'b')).toBe(false)
  })

  it("never lets another account's rows overwrite or delete a board", () => {
    const local = { meta: { updatedAt: 10 }, docUpdatedAt: 10, ownerId: 'a' }
    expect(decideRemote(row({ updated_at: 999 }), local, 'b')).toEqual({ action: 'skip' })
    expect(decideRemote(row({ updated_at: 999, deleted: true, data: null }), local, 'b')).toEqual({ action: 'skip' })
    expect(decideRemote(row({ updated_at: 999 }), local, 'a')).toEqual({ action: 'apply', needFile: true })
  })
})
