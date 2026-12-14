import { useEffect, useRef, useState } from 'react'
import {
  Copy,
  Download,
  Ellipsis,
  Moon,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash,
  Upload,
} from 'lucide-react'
import { BRAND_LINE, BRAND_NAME, BRAND_TAGLINE, Logo, Wordmark } from '../brand'
import { createBoard, deleteBoard, duplicateBoard, listBoards, loadBoard, renameBoard } from '../persistence/db'
import type { BoardMeta, El } from '../model/types'
import { navigate } from '../app/App'
import { setDark, useUi } from '../canvas/ui'
import { TEMPLATES } from '../templates'
import { TEMPLATE_ICONS } from '../templates/icons'
import { Popover } from './Popover'
import { toast } from './Toast'
import { importFile } from '../io/import'
import { withActivity } from './Activity'
import { BoardLoading, Delayed } from '../brand/motion'
import { IMPORT_ACCEPT } from './Dialogs'
import { download, safeName } from '../io/export/render'
import { toDoc } from '../io/format'
import { SyncHeaderButton } from './SyncMenu'
import { isSignedIn, useSync } from '../sync/state'

const scene = (els: El[]) => ({ elements: Object.fromEntries(els.map((e) => [e.id, e])), order: els.map((e) => e.id) })

function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} d ago`
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function Dashboard() {
  const [boards, setBoards] = useState<BoardMeta[] | null>(null)
  const [q, setQ] = useState('')
  const dark = useUi((s) => s.dark)
  const fileRef = useRef<HTMLInputElement>(null)

  const signedIn = useSync((s) => isSignedIn(s.status))
  const epochs = useSync((s) => s.epochs)

  const refresh = () => listBoards().then(setBoards)
  useEffect(() => {
    document.title = BRAND_NAME
  }, [])
  // Reload the list on mount and whenever sync changes a board.
  useEffect(() => {
    refresh()
  }, [epochs])

  const fromTemplate = async (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id)!
    const nid = await createBoard(id === 'blank' ? 'Untitled board' : t.name, scene(t.build()))
    navigate(`/b/${nid}`)
  }

  const onImport = async (files: FileList | null) => {
    const f = files?.[0]
    if (!f) return
    try {
      const res = await withActivity(`Importing ${f.name}`, () => importFile(f))
      if (!res.elements.length) return toast(`"${f.name}" has nothing to import.`, 'error')
      const name = res.kind === 'doc' ? res.name : f.name.replace(/\.[^.]+$/, '')
      const id = await createBoard(name, scene(res.elements))
      navigate(`/b/${id}`)
    } catch (e) {
      toast(`Couldn't read "${f.name}". ${(e as Error).message}`, 'error')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const list = (boards ?? []).filter((b) => b.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="h-full overflow-y-auto">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <Logo size={26} />
            <Wordmark className="text-[16px]" />
            <span className="ml-2 hidden text-[13px] text-[var(--muted)] sm:inline">{BRAND_LINE}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <SyncHeaderButton />
            <button className="btn-secondary h-8" onClick={() => fileRef.current?.click()} title="Open a file as a new board">
              <Download size={14} /> Import
            </button>
            <input ref={fileRef} type="file" accept={IMPORT_ACCEPT} className="hidden" onChange={(e) => onImport(e.target.files)} />
            <button className="tool-btn h-8 w-8" onClick={() => setDark(!dark)} aria-label={dark ? 'Use light theme' : 'Use dark theme'} title={dark ? 'Light theme' : 'Dark theme'}>
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pt-10 pb-20 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">Boards</h1>
            <p className="mt-1 text-[var(--muted)]">{BRAND_TAGLINE} {signedIn ? 'Boards are saved in this browser and synced to your account.' : 'Boards are saved in this browser.'}</p>
          </div>
          <button className="btn-primary" onClick={() => fromTemplate('blank')}>
            <Plus size={16} /> New board
          </button>
        </div>

        <section className="mt-8" aria-label="Templates">
          <h2 className="mb-3 text-[13px] font-medium text-[var(--muted)]">Start from a template</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.filter((t) => t.id !== 'blank').map((t) => {
              const I = TEMPLATE_ICONS[t.id] ?? Plus
              return (
                <button
                  key={t.id}
                  onClick={() => fromTemplate(t.id)}
                  className="group flex items-start gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition-colors hover:border-[var(--border-strong)]"
                >
                  <span className="mt-0.5 text-[var(--muted)] transition-colors group-hover:text-[var(--accent)]">
                    <I size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{t.name}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-[var(--muted)]">{t.description}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="mt-10" aria-label="Your boards">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-medium text-[var(--muted)]">{boards ? `${boards.length} board${boards.length === 1 ? '' : 's'}` : ''}</h2>
            {!!boards?.length && (
              <label className="flex h-8 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5">
                <Search size={14} className="text-[var(--muted)]" />
                <input className="w-40 bg-transparent text-[13px] outline-none" placeholder="Find a board" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            )}
          </div>
          {!boards && (
            <div className="flex justify-center py-12">
              <Delayed>
                <BoardLoading size={72} label="Loading boards" />
              </Delayed>
            </div>
          )}
          {boards && !boards.length && (
            <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center text-[var(--muted)]">
              No boards yet. Create one with <span className="font-medium text-[var(--text)]">New board</span>, start from a template, or import a file.
            </div>
          )}
          {boards && !!boards.length && !list.length && <p className="text-[var(--muted)]">No boards match “{q}”.</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {list.map((b) => (
              <BoardCard key={b.id} b={b} onChange={refresh} />
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}

function BoardCard({ b, onChange }: { b: BoardMeta; onChange: () => void }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(b.name)
  const [confirmDel, setConfirmDel] = useState(false)

  const commit = async () => {
    setRenaming(false)
    if (name.trim() && name !== b.name) {
      await renameBoard(b.id, name.trim())
      onChange()
    }
  }

  return (
    <div className="group overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] transition-colors hover:border-[var(--border-strong)]">
      <button className="block aspect-[16/10] w-full border-b border-[var(--border)] bg-[var(--bg)]" onClick={() => navigate(`/b/${b.id}`)} aria-label={`Open ${b.name}`}>
        {b.thumbnail ? (
          <img src={b.thumbnail} alt={b.summary ?? `Preview of ${b.name}`} className="h-full w-full object-contain p-4 dark:invert-[0.92] dark:hue-rotate-180" />
        ) : (
          <div className="flex h-full items-center justify-center text-[12px] text-[var(--muted)]">Empty board</div>
        )}
      </button>
      <div className="flex items-center gap-2 px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <input
              autoFocus
              className="w-full rounded bg-[var(--hover)] px-1 text-[13px] font-medium outline-none"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => e.key === 'Enter' && commit()}
            />
          ) : (
            <div className="truncate text-[13px] font-medium">{b.name}</div>
          )}
          <div className="text-[12px] text-[var(--muted)]">Edited {ago(b.updatedAt)}</div>
          <SyncNote id={b.id} />
        </div>
        <Popover
          align="end"
          side="top"
          className="w-48"
          trigger={(_, toggle) => (
            <button
              className="tool-btn h-8 w-8"
              onClick={() => {
                setConfirmDel(false)
                toggle()
              }}
              aria-label={`Actions for ${b.name}`}
            >
              <Ellipsis size={16} />
            </button>
          )}
        >
          {(close) => (
            <div className="flex flex-col">
              <button
                className="menu-item"
                onClick={() => {
                  close()
                  setRenaming(true)
                }}
              >
                <Pencil size={14} /> Rename
              </button>
              <button
                className="menu-item"
                onClick={async () => {
                  close()
                  await duplicateBoard(b.id)
                  onChange()
                }}
              >
                <Copy size={14} /> Duplicate
              </button>
              <button
                className="menu-item"
                onClick={async () => {
                  close()
                  const full = await loadBoard(b.id)
                  if (!full) return
                  download(new Blob([JSON.stringify(toDoc(b.name, full.doc, full.doc.settings), null, 2)], { type: 'application/json' }), `${safeName(b.name)}.vibeboard.json`)
                }}
              >
                <Upload size={14} /> Export as JSON
              </button>
              <button
                className="menu-item danger"
                onClick={async () => {
                  if (!confirmDel) return setConfirmDel(true)
                  close()
                  await deleteBoard(b.id)
                  onChange()
                }}
              >
                <Trash size={14} /> {confirmDel ? 'Delete permanently' : 'Delete'}
              </button>
            </div>
          )}
        </Popover>
      </div>
    </div>
  )
}

/** Quiet per-board notes for signed-in people: over the 25 MB limit, or synced with a different account. */
function SyncNote({ id }: { id: string }) {
  const note = useSync((s) => (!isSignedIn(s.status) ? null : s.otherAccount[id] ? 'other' : s.tooLarge[id] ? 'large' : null))
  if (note === 'other')
    return (
      <div className="text-[12px] text-[var(--muted)]" title="This board was synced with a different account on this browser. It stays here and syncs again when that account signs in.">
        Synced with another account
      </div>
    )
  if (note === 'large')
    return (
      <div className="text-[12px] text-[var(--muted)]" title="Boards over 25 MB, usually from large images, stay in this browser only.">
        Too large to sync
      </div>
    )
  return null
}
