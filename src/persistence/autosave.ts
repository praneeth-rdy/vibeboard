import { create } from 'zustand'
import { useBoard } from '../model/store'
import { saveBoard } from './db'
import { renderSvg } from '../io/export/render'
import { describeBoard } from '../model/describe'

/** 'saving' from the first unsaved edit until IndexedDB confirms the write; drives the indicator by the board name. */
export const useSaveStatus = create<{ status: 'idle' | 'saving' | 'saved' }>(() => ({ status: 'idle' }))
const setStatus = (status: 'idle' | 'saving' | 'saved') => useSaveStatus.setState({ status })

/** Persist the open board to IndexedDB whenever it changes (debounced). Returns an unsubscribe fn. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let thumbTimer: ReturnType<typeof setTimeout> | undefined
  let thumbnail: string | undefined

  let dirty = false
  const save = async () => {
    const s = useBoard.getState()
    if (!s.boardId) return
    const wasDirty = dirty
    dirty = false
    await saveBoard(
      { id: s.boardId, name: s.name, thumbnail, summary: describeBoard(s.order.map((id) => s.elements[id])) },
      { id: s.boardId, elements: s.elements, order: s.order, viewport: s.viewport, settings: s.settings },
    )
    if (wasDirty && !dirty) setStatus('saved')
  }

  const makeThumb = async () => {
    const s = useBoard.getState()
    if (!s.boardId) return
    try {
      if (!s.order.length) thumbnail = ''
      else {
        const { svg } = await renderSvg({ elements: s.elements, order: s.order }, { fonts: false, lightweight: true, padding: 24, background: null })
        thumbnail = svg.length < 600_000 ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : undefined
      }
      await save()
    } catch {
      /* thumbnails are best-effort */
    }
  }

  const schedule = (withThumb: boolean) => {
    if (withThumb) {
      dirty = true
      setStatus('saving')
    }
    clearTimeout(timer)
    timer = setTimeout(save, 400)
    if (withThumb) {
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
    void makeThumb()
  }
}
