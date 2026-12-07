import { useBoard } from '../model/store'
import { saveBoard } from './db'
import { renderSvg } from '../io/export/render'

/** Persist the open board to IndexedDB whenever it changes (debounced). Returns an unsubscribe fn. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let thumbTimer: ReturnType<typeof setTimeout> | undefined
  let thumbnail: string | undefined

  const save = async () => {
    const s = useBoard.getState()
    if (!s.boardId) return
    await saveBoard(
      { id: s.boardId, name: s.name, thumbnail },
      { id: s.boardId, elements: s.elements, order: s.order, viewport: s.viewport, settings: s.settings },
    )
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

  return () => {
    unsub()
    window.removeEventListener('pagehide', flush)
    clearTimeout(thumbTimer)
    flush()
    void makeThumb()
  }
}
