import { create } from 'zustand'
import { useBoard } from '../model/store'
import { db, saveBoard, saveThumbnail, saveViewport } from './db'
import { makeThumbnail } from './thumbnail'
import { describeBoard } from '../model/describe'

/** 'saving' from the first unsaved edit until IndexedDB confirms the write; drives the indicator by the board name. */
export const useSaveStatus = create<{ status: 'idle' | 'saving' | 'saved' }>(() => ({ status: 'idle' }))
const setStatus = (status: 'idle' | 'saving' | 'saved') => useSaveStatus.setState({ status })

/**
 * Persist the open board to IndexedDB whenever it changes (debounced). Returns an unsubscribe fn.
 * Content edits (rev) are saved as edits and bump the timestamps sync relies on; viewport moves and
 * thumbnails are saved without counting as edits.
 */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let thumbTimer: ReturnType<typeof setTimeout> | undefined
  let thumbnail: string | undefined
  const boardId = useBoard.getState().boardId

  let dirty = false
  let edited = false
  const save = async () => {
    const s = useBoard.getState()
    if (!s.boardId || s.boardId !== boardId) return
    const wasDirty = dirty
    dirty = false
    if (wasDirty) {
      await saveBoard(
        { id: s.boardId, name: s.name, summary: describeBoard(s.order.map((id) => s.elements[id])) },
        { id: s.boardId, elements: s.elements, order: s.order, viewport: s.viewport, settings: s.settings },
      )
      if (!dirty) setStatus('saved')
    } else {
      await saveViewport(s.boardId, s.viewport)
    }
  }

  const makeThumb = async () => {
    const s = useBoard.getState()
    if (!s.boardId || s.boardId !== boardId) return
    const next = await makeThumbnail({ elements: s.elements, order: s.order })
    if (next !== thumbnail) {
      thumbnail = next
      await saveThumbnail(s.boardId, next).catch(() => {})
    }
  }

  const schedule = (content: boolean) => {
    if (content) {
      dirty = true
      edited = true
      setStatus('saving')
    }
    clearTimeout(timer)
    timer = setTimeout(save, 400)
    if (content) {
      clearTimeout(thumbTimer)
      thumbTimer = setTimeout(makeThumb, 2500)
    }
  }

  const unsub = useBoard.subscribe((s, prev) => {
    if (!s.boardId || s.boardId !== prev.boardId) return
    if (s.rev !== prev.rev) schedule(true)
    else if (s.viewport !== prev.viewport) schedule(false)
  })

  const flush = () => {
    clearTimeout(timer)
    void save()
  }
  window.addEventListener('pagehide', flush)

  setStatus('idle')
  return () => {
    unsub()
    window.removeEventListener('pagehide', flush)
    clearTimeout(thumbTimer)
    flush()
    // Refresh the preview after edits, or make one for a board that has none yet (e.g. a new template board).
    if (edited) void makeThumb()
    else if (boardId) void db.boards.get(boardId).then((m) => {
        if (m && m.thumbnail === undefined) return makeThumb()
      })
  }
}
