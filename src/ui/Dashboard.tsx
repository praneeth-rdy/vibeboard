import { useEffect, useRef, useState } from 'react'
import { Copy, Download, Ellipsis, Moon, Pencil, Plus, Search, Sun, Trash, Upload } from 'lucide-react'
import { BRAND_NAME, BRAND_TAGLINE, Logo, Wordmark } from '../brand'
import { createBoard, deleteBoard, duplicateBoard, listBoards, loadBoard, renameBoard } from '../persistence/db'
import type { BoardMeta, El } from '../model/types'
import { navigate } from '../app/App'
import { setDark, useUi } from '../canvas/ui'
import { TEMPLATES } from '../templates'
import { Popover } from './Popover'
import { toast } from './Toast'
import { importFile } from '../io/import'
import { IMPORT_ACCEPT } from './Dialogs'
import { download, safeName } from '../io/export/render'
import { toDoc } from '../io/format'

const scene = (els: El[]) => ({ elements: Object.fromEntries(els.map((e) => [e.id, e])), order: els.map((e) => e.id) })

function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d}d ago`
  return new Date(t).toLocaleDateString()
}

export function Dashboard() {
  const [boards, setBoards] = useState<BoardMeta[] | null>(null)
  const [q, setQ] = useState('')
  const dark = useUi((s) => s.dark)
  const fileRef = useRef<HTMLInputElement>(null)

  const refresh = () => listBoards().then(setBoards)
  useEffect(() => {
    document.title = `${BRAND_NAME} · ${BRAND_TAGLINE}`
    refresh()
  }, [])

  const fromTemplate = async (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id)!
    const nid = await createBoard(id === 'blank' ? 'Untitled board' : t.name, scene(t.build()))
    navigate(`#/b/${nid}`)
  }

  const onImport = async (files: FileList | null) => {
    const f = files?.[0]
    if (!f) return
    try {
      const res = await importFile(f)
      if (!res.elements.length) return toast('Nothing to import in that file', 'error')
      const name = res.kind === 'doc' ? res.name : f.name.replace(/\.[^.]+$/, '')
      const id = await createBoard(name, scene(res.elements))
      navigate(`#/b/${id}`)
    } catch (e) {
      toast((e as Error).message || 'Import failed', 'error')
    }
  }

  const list = (boards ?? []).filter((b) => b.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="h-full overflow-y-auto">
      <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
        <div className="absolute -top-40 -left-40 h-[480px] w-[480px] rounded-full bg-[#7C5CFF] opacity-20 blur-[120px]" />
        <div className="absolute top-20 -right-40 h-[420px] w-[420px] rounded-full bg-[#FF4FD8] opacity-20 blur-[120px]" />
        <div className="absolute bottom-0 left-1/3 h-[300px] w-[300px] rounded-full bg-[#C6FF3D] opacity-10 blur-[120px]" />
      </div>
      <div className="relative mx-auto max-w-6xl px-5 py-6 sm:px-8">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Logo size={36} />
            <Wordmark className="text-2xl" />
          </div>
          <div className="flex items-center gap-2">
            <button className="panel tool-btn h-10 w-10 rounded-2xl" onClick={() => fileRef.current?.click()} title="Import a file as a new board" aria-label="Import">
              <Upload size={17} />
            </button>
            <input ref={fileRef} type="file" accept={IMPORT_ACCEPT} className="hidden" onChange={(e) => onImport(e.target.files)} />
            <button className="panel tool-btn h-10 w-10 rounded-2xl" onClick={() => setDark(!dark)} aria-label="Toggle theme">
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </header>

        <section className="mt-12 mb-10">
          <h1 className="max-w-2xl text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
            {BRAND_TAGLINE.split(',')[0]},<br />
            <span className="gradient-text">{BRAND_TAGLINE.split(',')[1]?.trim()}</span>
          </h1>
          <p className="mt-4 max-w-xl text-[var(--muted)]">
            An infinite canvas for brainstorms, flowcharts, schemas, mind maps, logic circuits, todos and habit trackers. Everything stays in your browser, with no account and no server.
          </p>
          <button
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-2xl bg-gradient-to-r from-[#7C5CFF] to-[#FF4FD8] px-6 font-semibold text-white shadow-[0_12px_30px_-10px_rgba(124,92,255,0.9)] transition-transform hover:scale-[1.03] active:scale-95"
            onClick={() => fromTemplate('blank')}
          >
            <Plus size={18} /> New board
          </button>
        </section>

        <section className="mb-10">
          <h2 className="mb-3 text-sm font-bold tracking-wider text-[var(--muted)] uppercase">Start from a template</h2>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {TEMPLATES.filter((t) => t.id !== 'blank').map((t) => (
              <button
                key={t.id}
                onClick={() => fromTemplate(t.id)}
                className="panel flex w-44 shrink-0 flex-col items-start gap-1 rounded-2xl p-4 text-left transition-transform hover:-translate-y-0.5 hover:border-[#7C5CFF]"
              >
                <span className="text-2xl">{t.emoji}</span>
                <span className="text-sm font-semibold">{t.name}</span>
                <span className="line-clamp-2 text-xs text-[var(--muted)]">{t.description}</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold tracking-wider text-[var(--muted)] uppercase">Your boards {boards ? `· ${boards.length}` : ''}</h2>
            <label className="panel flex items-center gap-2 rounded-xl px-3 py-1.5">
              <Search size={15} className="text-[var(--muted)]" />
              <input className="w-40 bg-transparent text-sm outline-none" placeholder="Search boards" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
          {boards && !boards.length && (
            <div className="panel rounded-3xl p-10 text-center text-[var(--muted)]">No boards yet. Hit <b>New board</b> or pick a template ✨</div>
          )}
          <div className="grid grid-cols-1 gap-4 pb-16 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {list.map((b) => (
              <BoardCard key={b.id} b={b} onChange={refresh} />
            ))}
          </div>
        </section>
      </div>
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
    <div className="panel group relative overflow-hidden rounded-3xl transition-transform hover:-translate-y-0.5">
      <button className="block aspect-[16/10] w-full bg-[var(--bg)]" onClick={() => navigate(`#/b/${b.id}`)} aria-label={`Open ${b.name}`}>
        {b.thumbnail ? (
          <img src={b.thumbnail} alt="" className="h-full w-full object-contain p-4 dark:invert-[0.93] dark:hue-rotate-180" />
        ) : (
          <div className="flex h-full items-center justify-center text-4xl opacity-30">✏️</div>
        )}
      </button>
      <div className="flex items-center gap-2 border-t border-[var(--border)] px-4 py-3">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <input
              autoFocus
              className="w-full rounded-md bg-[var(--hover)] px-1 text-sm font-semibold outline-none"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => e.key === 'Enter' && commit()}
            />
          ) : (
            <div className="truncate text-sm font-semibold">{b.name}</div>
          )}
          <div className="text-xs text-[var(--muted)]">Edited {ago(b.updatedAt)}</div>
        </div>
        <Popover
          align="end"
          side="top"
          className="w-48"
          trigger={(_, toggle) => (
            <button className="tool-btn h-8 w-8" onClick={toggle} aria-label="Board actions">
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
                <Pencil size={15} /> Rename
              </button>
              <button
                className="menu-item"
                onClick={async () => {
                  close()
                  await duplicateBoard(b.id)
                  onChange()
                }}
              >
                <Copy size={15} /> Duplicate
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
                <Download size={15} /> Export JSON
              </button>
              <button
                className="menu-item text-red-500"
                onClick={async () => {
                  if (!confirmDel) return setConfirmDel(true)
                  close()
                  await deleteBoard(b.id)
                  onChange()
                }}
              >
                <Trash size={15} /> {confirmDel ? 'Click again to delete' : 'Delete'}
              </button>
            </div>
          )}
        </Popover>
      </div>
    </div>
  )
}
