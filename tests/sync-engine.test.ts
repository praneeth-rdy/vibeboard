import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

/*
 * Engine-level test of the per-board account-ownership guard, against an in-memory fake of the
 * Supabase tables and Storage the engine uses (row-level ownership by user, last-writer-wins trigger,
 * upsert returning only accepted rows).
 */

type Row = { user_id: string; app: string; kind: string; id: string; data: unknown; deleted: boolean; updated_at: number; server_updated_at: string }

const server = {
  rows: [] as Row[],
  files: new Map<string, string>(),
  appStates: new Set<string>(),
  clock: Date.parse('2026-12-17T00:00:00Z'),
  uid: '',
  stamp() {
    this.clock += 1
    return new Date(this.clock).toISOString()
  },
  /** Put a row as if another device of `uid` wrote it. */
  seed(uid: string, row: Omit<Row, 'user_id' | 'app' | 'kind' | 'server_updated_at'>, doc?: unknown) {
    server.appStates.add(uid)
    server.rows = server.rows.filter((r) => !(r.user_id === uid && r.id === row.id))
    server.rows.push({ ...row, user_id: uid, app: 'vibeboard', kind: 'board', server_updated_at: server.stamp() })
    const v = (row.data as { docUpdatedAt?: number } | null)?.docUpdatedAt
    if (doc && v) server.files.set(`${uid}/vibeboard/${row.id}/${v}.json`, JSON.stringify({ type: 'vibeboard-board', version: 1, doc }))
  },
  rowsOf: (uid: string) => server.rows.filter((r) => r.user_id === uid),
}

type Filter = [string, 'eq' | 'gt', unknown]

function query(table: string) {
  let op: 'select' | 'upsert' | 'update' = 'select'
  let payload: unknown
  let opts: { ignoreDuplicates?: boolean } = {}
  let single = false
  let returning = false
  let limit = Infinity
  const filters: Filter[] = []
  const match = (r: Record<string, unknown>) => filters.every(([k, f, v]) => (f === 'eq' ? r[k] === v : String(r[k]) > String(v)))

  const run = () => {
    const uid = server.uid
    if (table === 'profiles') return { data: single ? { delete_after: null } : [], error: null }
    if (table === 'app_states') {
      if (op === 'upsert') return { data: null, error: (server.appStates.add(uid), null) }
      if (op === 'update') return { data: null, error: null }
      return { data: server.appStates.has(uid) ? { deleted_at: null } : null, error: null }
    }
    // sync_items, scoped to the signed-in user as RLS would
    if (op === 'select') {
      const data = server.rows
        .filter((r) => r.user_id === uid && match(r))
        .sort((a, b) => a.server_updated_at.localeCompare(b.server_updated_at))
        .slice(0, limit)
        .map((r) => ({ ...r }))
      return { data, error: null }
    }
    const accepted: { id: string }[] = []
    for (const input of payload as Row[]) {
      if (input.user_id !== uid) return { data: null, error: { message: 'row-level security' } }
      const prev = server.rows.find((r) => r.user_id === uid && r.app === input.app && r.kind === input.kind && r.id === input.id)
      if (prev && input.updated_at < prev.updated_at) continue // trigger skips stale writes
      const next = { ...input, server_updated_at: server.stamp() }
      if (prev) Object.assign(prev, next)
      else server.rows.push(next)
      accepted.push({ id: input.id })
    }
    return { data: returning ? accepted : null, error: null }
  }

  const b = {
    select(_cols?: string) {
      if (op === 'upsert') returning = true
      return b
    },
    upsert(p: unknown, o: { ignoreDuplicates?: boolean } = {}) {
      op = 'upsert'
      payload = p
      opts = o
      void opts
      return b
    },
    update(p: unknown) {
      op = 'update'
      payload = p
      return b
    },
    eq(k: string, v: unknown) {
      filters.push([k, 'eq', v])
      return b
    },
    gt(k: string, v: unknown) {
      filters.push([k, 'gt', v])
      return b
    },
    order() {
      return b
    },
    limit(n: number) {
      limit = n
      return b
    },
    maybeSingle() {
      single = true
      return b
    },
    then<T>(ok: (v: ReturnType<typeof run>) => T, bad?: (e: unknown) => T) {
      return Promise.resolve().then(run).then(ok, bad)
    },
  }
  return b
}

const ownPath = (path: string) => path.startsWith(`${server.uid}/vibeboard/`)

const fakeClient = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: server.uid, email: `${server.uid}@example.test` } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  },
  from: query,
  storage: {
    from: () => ({
      async upload(path: string, body: Blob) {
        if (!ownPath(path)) return { data: null, error: { message: 'row-level security' } }
        server.files.set(path, await body.text())
        return { data: { path }, error: null }
      },
      async download(path: string) {
        const text = ownPath(path) ? server.files.get(path) : undefined
        if (text === undefined) return { data: null, error: { message: 'Object not found', status: 404 } }
        return { data: new Blob([text], { type: 'application/json' }), error: null }
      },
      async remove(paths: string[]) {
        for (const p of paths) if (ownPath(p)) server.files.delete(p)
        return { data: null, error: null }
      },
    }),
  },
}

vi.mock('@supabase/ssr', () => ({ createBrowserClient: () => fakeClient }))

let engine: typeof import('../src/sync/engine')
let dbm: typeof import('../src/persistence/db')
let state: typeof import('../src/sync/state')

beforeAll(async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://testref.supabase.co')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
  document.cookie = 'sb-testref-auth-token=fake'
  engine = await import('../src/sync/engine')
  dbm = await import('../src/persistence/db')
  state = await import('../src/sync/state')
})

afterAll(() => {
  vi.unstubAllEnvs()
})

/** Sign in as `uid` on this device, run the first sync cycle, then sign out (local data stays). */
async function session(uid: string, between?: () => Promise<void>) {
  server.uid = uid
  await engine.start()
  await between?.()
  await engine.signOut()
}

const docFor = (id: string) => ({ id, elements: {}, order: [], settings: { grid: 'dots', snap: false } })

describe('sync engine: boards stay with the account they synced to', () => {
  it('keeps A’s boards out of B, lets B’s boards in, adopts local-only boards, and resumes A', async () => {
    const { db, createBoard, renameBoard } = dbm

    // 1. On this device, A signs in and syncs board a1.
    const a1 = await createBoard('A one')
    await session('userA')
    expect(server.rowsOf('userA').map((r) => r.id)).toEqual([a1])
    expect((await db.synced.get(a1))?.userId).toBe('userA')

    // 2. Signed out: a local-only board. B already has a board elsewhere, and B's rows try to
    //    overwrite and delete a1 (same id), with newer stamps.
    const local = await createBoard('Local only')
    const b1Version = Date.now() - 1000
    server.seed('userB', { id: 'b1-remote', deleted: false, updated_at: b1Version, data: { name: 'B remote', createdAt: 1, docUpdatedAt: b1Version } }, docFor('b1-remote'))
    const a1Before = (await db.boards.get(a1))!
    server.seed('userB', { id: a1, deleted: false, updated_at: a1Before.updatedAt + 10_000, data: { name: 'Hijacked', createdAt: 1, docUpdatedAt: 5 } })

    // 3. B signs in on this device.
    let otherAccountWhileB: Record<string, true> = {}
    await session('userB', async () => {
      otherAccountWhileB = state.useSync.getState().otherAccount
    })

    // A's board was not pushed into B (B's only a1 row is the one seeded), nor uploaded to B's storage.
    const bRows = server.rowsOf('userB')
    expect(bRows.filter((r) => r.id === a1)).toHaveLength(1)
    expect(bRows.find((r) => r.id === a1)!.data).toMatchObject({ name: 'Hijacked' })
    expect([...server.files.keys()].some((p) => p.startsWith(`userB/vibeboard/${a1}/`))).toBe(false)
    // ...and B's rows did not overwrite it locally.
    expect((await db.boards.get(a1))?.name).toBe('A one')
    expect((await db.boards.get(a1))?.updatedAt).toBe(a1Before.updatedAt)
    expect((await db.synced.get(a1))?.userId).toBe('userA')
    expect(otherAccountWhileB[a1]).toBe(true)

    // B's remote board arrived, with its content.
    expect((await db.boards.get('b1-remote'))?.name).toBe('B remote')
    expect((await db.docs.get('b1-remote'))?.updatedAt).toBe(b1Version)
    // The local-only board is now B's and was pushed to B, content included.
    expect((await db.synced.get(local))?.userId).toBe('userB')
    expect(bRows.map((r) => r.id)).toContain(local)
    expect([...server.files.keys()].some((p) => p.startsWith(`userB/vibeboard/${local}/`))).toBe(true)
    // Nothing of B's reached A.
    expect(server.rowsOf('userA').map((r) => r.id)).toEqual([a1])

    // 4. B's tombstone for a1 must not delete A's board.
    server.seed('userB', { id: a1, deleted: true, updated_at: a1Before.updatedAt + 20_000, data: null })
    // A's board edited while B is signed in (or signed out) stays A's.
    await session('userB', async () => {
      await renameBoard(a1, 'A one, renamed')
    })
    expect(await db.boards.get(a1)).toBeDefined()
    expect(await db.tombstones.get(a1)).toBeUndefined()
    expect(server.rowsOf('userB').find((r) => r.id === a1)!.deleted).toBe(true) // only B's own seeded row

    // 5. A signs back in: A's edit syncs to A; B's boards (local and remote) stay out of A.
    await session('userA')
    const aRows = server.rowsOf('userA')
    expect(aRows.map((r) => r.id)).toEqual([a1])
    expect(aRows[0].data).toMatchObject({ name: 'A one, renamed' })
    expect((await db.synced.get(a1))?.userId).toBe('userA')
    expect((await db.synced.get(local))?.userId).toBe('userB')
  })
})
