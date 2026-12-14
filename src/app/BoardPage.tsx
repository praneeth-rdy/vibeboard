import { useEffect, useState } from 'react'
import { useBoard } from '../model/store'
import { loadBoard } from '../persistence/db'
import { startAutosave } from '../persistence/autosave'
import { Canvas } from '../canvas/Canvas'
import { Toolbar } from '../ui/Toolbar'
import { StylePanel } from '../ui/StylePanel'
import { Minimap, TopBar, ZoomControls } from '../ui/Chrome'
import { Dialogs } from '../ui/Dialogs'
import { useBoardShortcuts } from './shortcuts'
import { useUi, screenToWorld } from '../canvas/ui'
import { importIntoBoard } from './importing'
import { zoomToFit } from '../model/commands'
import { navigate } from './App'
import { BRAND_NAME } from '../brand'
import { BoardLoading, Delayed } from '../brand/motion'
import { isSignedIn, useSync } from '../sync/state'

export function BoardPage({ id }: { id: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [dragOver, setDragOver] = useState(false)
  const name = useBoard((s) => s.name)
  const syncing = useSync((s) => isSignedIn(s.status) && s.status !== 'stopped')
  useBoardShortcuts()

  useEffect(() => {
    let stop: (() => void) | undefined
    let alive = true
    loadBoard(id).then((b) => {
      if (!alive) return
      if (!b) return setState('missing')
      useBoard.getState().load({ ...b.doc, id, name: b.meta.name })
      const fresh = b.doc.viewport.x === 0 && b.doc.viewport.y === 0 && b.doc.viewport.zoom === 1
      setState('ready')
      // centre new / unvisited boards once the canvas has measured itself
      requestAnimationFrame(() => {
        if (fresh) {
          if (b.doc.order.length) zoomToFit()
          else {
            const { size } = useUi.getState()
            useBoard.getState().setViewport({ x: size.w / 2, y: size.h / 2 })
          }
        }
      })
      stop = startAutosave()
    })
    return () => {
      alive = false
      stop?.()
    }
  }, [id])

  useEffect(() => {
    document.title = name ? `${name} · ${BRAND_NAME}` : BRAND_NAME
  }, [name])

  if (state === 'missing')
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <div className="text-base font-medium">This board isn't saved in this browser.</div>
        <p className="max-w-sm text-center text-[var(--muted)]">
          {syncing
            ? 'If it was made on another device you sync with, it opens here once it has synced. Otherwise it may have been deleted.'
            : 'Boards are stored locally, so a link only opens on the device it was made on. Export the board as JSON to move it.'}
        </p>
        <button className="btn-secondary" onClick={() => navigate('/')}>
          All boards
        </button>
      </div>
    )
  if (state === 'loading') return <Loading />

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
      onDrop={async (e) => {
        e.preventDefault()
        setDragOver(false)
        const r = e.currentTarget.getBoundingClientRect()
        const at = screenToWorld({ x: e.clientX - r.left, y: e.clientY - r.top }, useBoard.getState().viewport)
        for (const f of e.dataTransfer.files) await importIntoBoard(f, at)
      }}
    >
      <Canvas />
      <EmptyHint />
      <TopBar />
      <Toolbar />
      <StylePanel />
      <ZoomControls />
      <Minimap />
      <Dialogs />
      {dragOver && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)] text-base font-medium text-[var(--accent)]">
          Drop files to import them onto this board
        </div>
      )}
    </div>
  )
}

/** Board loading: the brand's wave tile, shown only if opening takes long enough to notice. */
function Loading() {
  return (
    <div className="flex h-full items-center justify-center">
      <Delayed>
        <BoardLoading />
      </Delayed>
    </div>
  )
}

/** An empty board is an invitation to act. */
function EmptyHint() {
  const empty = useBoard((s) => s.order.length === 0)
  const busy = useBoard((s) => s.tool !== 'select' || s.editing !== null)
  if (!empty || busy) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <p className="text-[14px] text-[var(--muted)]">
        Double-click anywhere to start. Or press <span className="hint-kbd">?</span> for shortcuts.
      </p>
    </div>
  )
}
