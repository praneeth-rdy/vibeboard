import { describe, expect, it } from 'vitest'
import { contentPath, decideRemote, latestServerTime, parseBoardRow, planPush, pullFrom, type BoardRow } from '../src/sync/merge'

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
    expect(decideRemote(row(), {})).toEqual({ action: 'apply', needFile: true })
  })

  it('skips rows that are not newer than the local copy (last writer wins, echoes ignored)', () => {
    expect(decideRemote(row({ updated_at: 200 }), { meta: { updatedAt: 200 }, docUpdatedAt: 150 })).toEqual({ action: 'skip' })
    expect(decideRemote(row({ updated_at: 100 }), { meta: { updatedAt: 200 }, docUpdatedAt: 150 })).toEqual({ action: 'skip' })
  })

  it('applies a newer rename without downloading unchanged content', () => {
    expect(decideRemote(row(), { meta: { updatedAt: 160 }, docUpdatedAt: 150 })).toEqual({ action: 'apply', needFile: false })
  })

  it('downloads content when the remote content is newer', () => {
    expect(decideRemote(row(), { meta: { updatedAt: 120 }, docUpdatedAt: 120 })).toEqual({ action: 'apply', needFile: true })
  })

  it('applies a newer remote delete, and ignores an older one', () => {
    expect(decideRemote(row({ deleted: true, data: null, updated_at: 300 }), { meta: { updatedAt: 200 }, docUpdatedAt: 200 })).toEqual({ action: 'delete' })
    expect(decideRemote(row({ deleted: true, data: null, updated_at: 100 }), { meta: { updatedAt: 200 }, docUpdatedAt: 200 })).toEqual({ action: 'skip' })
  })

  it('keeps a local delete over an older remote edit, but a newer edit brings the board back', () => {
    expect(decideRemote(row({ updated_at: 200 }), { tombstone: { deletedAt: 250 } })).toEqual({ action: 'skip' })
    expect(decideRemote(row({ updated_at: 300 }), { tombstone: { deletedAt: 250 } })).toEqual({ action: 'apply', needFile: true })
  })

  it('never creates an empty board from a row whose content was too large to upload', () => {
    const big = row({ data: { name: 'Big', createdAt: 1, docUpdatedAt: 0, tooLarge: true } })
    expect(decideRemote(big, {})).toEqual({ action: 'skip' })
    expect(decideRemote(big, { meta: { updatedAt: 100 }, docUpdatedAt: 100 })).toEqual({ action: 'apply', needFile: false })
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
    ['same', { metaUpdatedAt: 20, docUpdatedAt: 20 }],
    ['renamed', { metaUpdatedAt: 25, docUpdatedAt: 5 }],
    ['edited', { metaUpdatedAt: 35, docUpdatedAt: 35 }],
    ['gone', { metaUpdatedAt: 50, docUpdatedAt: 50 }],
  ])

  it('pushes new and changed boards, uploading content only when it changed', () => {
    expect(planPush(boards, docs, [], synced)).toEqual([
      { type: 'board', id: 'new', needFile: true },
      { type: 'board', id: 'renamed', needFile: false },
      { type: 'board', id: 'edited', needFile: true },
    ])
  })

  it('pushes deletes newer than what was synced, as tombstones', () => {
    expect(planPush([], new Map(), [{ id: 'gone', deletedAt: 60 }, { id: 'old', deletedAt: 1 }], synced)).toEqual([
      { type: 'delete', id: 'gone', deletedAt: 60 },
      { type: 'delete', id: 'old', deletedAt: 1 },
    ])
    expect(planPush([], new Map(), [{ id: 'gone', deletedAt: 50 }], synced)).toEqual([])
  })

  it('pushes local content that is newer than the account even when a remote rename won the row', () => {
    const s = new Map([['b', { metaUpdatedAt: 100, docUpdatedAt: 50 }]])
    expect(planPush([{ id: 'b', updatedAt: 100 }], new Map([['b', 80]]), [], s)).toEqual([{ type: 'board', id: 'b', needFile: true }])
  })

  it('does not retry a too-large version until the content changes again', () => {
    const s = new Map([['b', { metaUpdatedAt: 100, docUpdatedAt: 0, tooLargeAt: 100 }]])
    expect(planPush([{ id: 'b', updatedAt: 100 }], new Map([['b', 100]]), [], s)).toEqual([])
    expect(planPush([{ id: 'b', updatedAt: 120 }], new Map([['b', 120]]), [], s)).toEqual([{ type: 'board', id: 'b', needFile: true }])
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

  it('stores content at <uid>/vibeboard/<boardId>.json', () => {
    expect(contentPath('u1', 'b1')).toBe('u1/vibeboard/b1.json')
  })
})
