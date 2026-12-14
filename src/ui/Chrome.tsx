import { useRef } from 'react'
import { create } from 'zustand'
import {
  ArrowLeft,
  Command,
  Download,
  FileCode,
  Grid3x3,
  Keyboard,
  LayoutTemplate,
  Magnet,
  Map as MapIcon,
  Maximize,
  Menu,
  Moon,
  Plus,
  Redo2,
  Sun,
  Trash,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useBoard } from '../model/store'
import { setDark, useUi, zoomAt, zoomBy } from '../canvas/ui'
import { zoomToFit } from '../model/commands'
import { Logo, Wordmark } from '../brand'
import { SavingMark } from '../brand/motion'
import { useSaveStatus } from '../persistence/autosave'
import { Popover, Tip } from './Popover'
import { navigate } from '../app/App'
import { createBoard } from '../persistence/db'
import { getBounds, rectsIntersect, unionRects } from '../model/geometry'
import { SyncMenuItems } from './SyncMenu'

export function TopBar() {
  const name = useBoard((s) => s.name)
  const setName = useBoard((s) => s.setName)
  const grid = useBoard((s) => s.settings.grid)
  const snap = useBoard((s) => s.settings.snap)
  const setSettings = useBoard((s) => s.setSettings)
  const dark = useUi((s) => s.dark)
  const set = useUi((s) => s.set)

  const item = (icon: React.ReactNode, label: string, onClick: () => void, kbd?: string, danger?: boolean) => (
    <button className={`menu-item ${danger ? 'danger' : ''}`} onClick={onClick}>
      <span className={danger ? '' : 'text-[var(--muted)]'}>{icon}</span>
      {label}
      {kbd && <span className="kbd">{kbd}</span>}
    </button>
  )

  return (
    <>
      <div data-ui className="panel absolute top-3 left-3 z-30 flex items-center gap-1 rounded-xl p-1 pr-2">
        <Popover
          className="w-64"
          trigger={(_, toggle) => (
            <button className="tool-btn" onClick={toggle} aria-label="Menu">
              <Menu size={18} />
            </button>
          )}
        >
          {(close) => {
            const run = (f: () => void) => () => {
              close()
              f()
            }
            return (
              <div className="flex flex-col">
                {item(<ArrowLeft size={16} />, 'All boards', run(() => navigate('/')))}
                {item(<Plus size={16} />, 'New board', run(async () => navigate(`/b/${await createBoard()}`)))}
                <div className="my-1 h-px bg-[var(--border)]" />
                {item(<LayoutTemplate size={16} />, 'Insert template…', run(() => set({ panel: 'templates' })))}
                {item(<Download size={16} />, 'Import file…', run(() => set({ panel: 'import' })), '⌘O')}
                {item(<FileCode size={16} />, 'Import Mermaid…', run(() => set({ panel: 'mermaid' })))}
                {item(<Upload size={16} />, 'Export…', run(() => set({ panel: 'export' })), '⇧⌘E')}
                <div className="my-1 h-px bg-[var(--border)]" />
                {item(<Grid3x3 size={16} />, `Grid: ${grid}`, () => setSettings({ grid: grid === 'dots' ? 'lines' : grid === 'lines' ? 'none' : 'dots' }))}
                {item(<Magnet size={16} />, `Snap to grid: ${snap ? 'on' : 'off'}`, () => setSettings({ snap: !snap }))}
                {item(dark ? <Sun size={16} /> : <Moon size={16} />, dark ? 'Light mode' : 'Dark mode', () => setDark(!dark))}
                {item(<Command size={16} />, 'Command palette', run(() => set({ panel: 'palette' })), '⌘K')}
                {item(<Keyboard size={16} />, 'Keyboard shortcuts', run(() => set({ panel: 'shortcuts' })), '?')}
                <SyncMenuItems close={close} />
                <div className="my-1 h-px bg-[var(--border)]" />
                {item(<Trash size={16} />, 'Clear canvas', run(() => {
                  if (!useBoard.getState().order.length) return
                  useBoard.getState().mutate((d) => {
                    d.elements = {}
                    d.order = []
                  })
                }), undefined, true)}
              </div>
            )
          }}
        </Popover>
        <button className="flex items-center gap-1.5 rounded-xl px-1.5 py-1 hover:bg-[var(--hover)]" onClick={() => navigate('/')} aria-label="All boards">
          <Logo size={22} />
          <Wordmark className="hidden text-[14px] lg:inline" />
        </button>
        <span className="mx-1 hidden h-5 w-px bg-[var(--border)] sm:block" />
        <input
          className="hidden w-44 rounded-md bg-transparent px-1.5 py-1 text-[13px] font-medium outline-none hover:bg-[var(--hover)] focus:bg-[var(--hover)] sm:block"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="Board name"
        />
        <SaveState />
      </div>
      <div data-ui className="absolute top-3 right-3 z-30 flex items-center gap-2">
        <button className="btn-secondary shadow-[var(--shadow)]" onClick={() => set({ panel: 'import' })} title="Import (⌘O)">
          <Download size={15} /> Import
        </button>
        <button className="btn-primary shadow-[var(--shadow)]" onClick={() => set({ panel: 'export' })} title="Export (⇧⌘E)">
          <Upload size={15} /> Export
        </button>
      </div>
    </>
  )
}

/** "Saving to saved" next to the board name, in the brand's words: saved in this browser. Sync status lives in the menu, for signed-in people only. */
function SaveState() {
  const status = useSaveStatus((s) => s.status)
  if (status === 'idle') return null
  const saving = status === 'saving'
  return (
    <span className="ml-1 flex items-center gap-1.5 text-[12px] text-[var(--muted)]" role="status" title={saving ? 'Saving' : 'Saved in this browser'}>
      <SavingMark saving={saving} size={14} />
      <span className="hidden xl:inline">{saving ? 'Saving' : 'Saved in this browser'}</span>
    </span>
  )
}

export function ZoomControls() {
  const zoom = useBoard((s) => s.viewport.zoom)
  const canUndo = useBoard((s) => s.past.length > 0)
  const canRedo = useBoard((s) => s.future.length > 0)
  const undo = useBoard((s) => s.undo)
  const redo = useBoard((s) => s.redo)
  const size = useUi((s) => s.size)
  return (
    <div data-ui className="absolute bottom-3 left-3 z-20 flex gap-2">
      <div className="panel flex items-center gap-0.5 rounded-xl p-1">
        <button className="tool-btn h-8 w-8" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out" title="Zoom out (⌘-)">
          <ZoomOut size={16} />
        </button>
        <button className="min-w-14 rounded-md px-1 font-mono text-xs tabular-nums hover:bg-[var(--hover)]" onClick={() => zoomAt({ x: size.w / 2, y: size.h / 2 }, 1)} title="Reset to 100% (⌘0)">
          {Math.round(zoom * 100)}%
        </button>
        <button className="tool-btn h-8 w-8" onClick={() => zoomBy(1.2)} aria-label="Zoom in" title="Zoom in (⌘+)">
          <ZoomIn size={16} />
        </button>
        <button className="tool-btn h-8 w-8" onClick={zoomToFit} aria-label="Zoom to fit" title="Zoom to fit (⇧1)">
          <Maximize size={15} />
        </button>
      </div>
      <div className="panel flex items-center gap-0.5 rounded-xl p-1">
        <button className="tool-btn h-8 w-8" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (⌘Z)">
          <Undo2 size={16} />
        </button>
        <button className="tool-btn h-8 w-8" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (⇧⌘Z)">
          <Redo2 size={16} />
        </button>
      </div>
    </div>
  )
}

const MM_W = 200
const MM_H = 140

export function Minimap() {
  const elements = useBoard((s) => s.elements)
  const order = useBoard((s) => s.order)
  const vp = useBoard((s) => s.viewport)
  const size = useUi((s) => s.size)
  const show = useMini()
  const dragging = useRef(false)

  const view = { x: -vp.x / vp.zoom, y: -vp.y / vp.zoom, w: size.w / vp.zoom, h: size.h / vp.zoom }
  const rects = order.slice(0, 3000).map((id) => ({ id, el: elements[id], b: getBounds(elements[id], elements) }))
  const world = unionRects([view, ...rects.map((r) => r.b)])!
  const k = Math.min(MM_W / world.w, MM_H / world.h)
  const ox = (MM_W - world.w * k) / 2 - world.x * k
  const oy = (MM_H - world.h * k) / 2 - world.y * k

  const jump = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const wx = (e.clientX - r.left - ox) / k
    const wy = (e.clientY - r.top - oy) / k
    useBoard.getState().setViewport({ x: size.w / 2 - wx * vp.zoom, y: size.h / 2 - wy * vp.zoom })
  }

  return (
    <div data-ui className="absolute right-3 bottom-3 z-20 flex flex-col items-end gap-2">
      {show.on && (
        <div className="panel pop overflow-hidden rounded-xl">
          <svg
            width={MM_W}
            height={MM_H}
            className="block cursor-pointer"
            onPointerDown={(e) => {
              dragging.current = true
              e.currentTarget.setPointerCapture(e.pointerId)
              jump(e)
            }}
            onPointerMove={(e) => dragging.current && jump(e)}
            onPointerUp={() => (dragging.current = false)}
          >
            {rects.map(({ id, el, b }) =>
              rectsIntersect(b, world) ? (
                <rect
                  key={id}
                  x={b.x * k + ox}
                  y={b.y * k + oy}
                  width={Math.max(1.5, b.w * k)}
                  height={Math.max(1.5, b.h * k)}
                  rx={1}
                  fill={el.type === 'frame' ? 'none' : el.type === 'sticky' ? el.style.fill : 'var(--muted)'}
                  fillOpacity={el.type === 'sticky' ? 1 : 0.4}
                  stroke={el.type === 'frame' ? 'var(--muted)' : 'none'}
                  strokeWidth={0.75}
                />
              ) : null,
            )}
            <rect x={view.x * k + ox} y={view.y * k + oy} width={view.w * k} height={view.h * k} rx={2} fill="var(--accent)" fillOpacity={0.06} stroke="var(--accent)" strokeWidth={1.25} />
          </svg>
        </div>
      )}
      <Tip label={show.on ? 'Hide minimap' : 'Show minimap'}>
        <button className="panel tool-btn h-9 w-9 rounded-xl" data-active={show.on} onClick={show.toggle} aria-label="Toggle minimap">
          <MapIcon size={16} />
        </button>
      </Tip>
    </div>
  )
}

const useMini = create<{ on: boolean; toggle: () => void }>((set) => ({
  on: (() => {
    try {
      return localStorage.getItem('vibeboard:minimap') !== '0'
    } catch {
      return true
    }
  })(),
  toggle: () =>
    set((s) => {
      try {
        localStorage.setItem('vibeboard:minimap', s.on ? '0' : '1')
      } catch {
        /* ignore */
      }
      return { on: !s.on }
    }),
}))
