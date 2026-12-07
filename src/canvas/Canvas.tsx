import { useEffect, useMemo, useRef } from 'react'
import { useBoard } from '../model/store'
import type { El, Rect } from '../model/types'
import { getBounds, rectsIntersect } from '../model/geometry'
import { ElementView, MindLinks } from './renderers/ElementView'
import { evaluateLogic } from './logic'
import { useCanvasInput, editKey } from './interactions'
import { useUi } from './ui'
import { Overlay } from './Overlay'
import { InlineEditor } from './InlineEditor'
import { freehandPath } from './paths'

const boundsCache = new WeakMap<El, Rect>()
function cachedBounds(el: El, els: Record<string, El>) {
  if (el.type === 'connector') return getBounds(el, els)
  let b = boundsCache.get(el)
  if (!b) {
    b = getBounds(el, els)
    boundsCache.set(el, b)
  }
  return b
}

const CURSORS: Record<string, string> = {
  hand: 'grab',
  text: 'text',
  eraser: 'cell',
  laser: 'crosshair',
  select: 'default',
}

export function Canvas() {
  const ref = useRef<HTMLDivElement>(null)
  const elements = useBoard((s) => s.elements)
  const order = useBoard((s) => s.order)
  const viewport = useBoard((s) => s.viewport)
  const selection = useBoard((s) => s.selection)
  const editing = useBoard((s) => s.editing)
  const tool = useBoard((s) => s.tool)
  const grid = useBoard((s) => s.settings.grid)
  useBoard((s) => s.fontEpoch)
  const size = useUi((s) => s.size)
  const draft = useUi((s) => s.draft)
  const erasing = useUi((s) => s.erasing)
  const spaceDown = useUi((s) => s.spaceDown)

  useCanvasInput(ref)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      useUi.getState().set({ size: { w: r.width, h: r.height } })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { x, y, zoom } = viewport
  const view: Rect = { x: -x / zoom - 200 / zoom, y: -y / zoom - 200 / zoom, w: size.w / zoom + 400 / zoom, h: size.h / zoom + 400 / zoom }

  const visible = order.filter((id) => {
    const el = elements[id]
    return el && rectsIntersect(cachedBounds(el, elements), view)
  })
  const logic = useMemo(() => evaluateLogic(elements), [elements])
  const selSet = new Set(selection)
  const eraseSet = new Set(erasing)
  const hasMind = visible.some((id) => elements[id]?.type === 'mindnode')

  // grid as a CSS background: infinite and cheap
  const gs = 20 * zoom
  const showGrid = grid !== 'none' && gs >= 6
  const major = gs * 5
  const bgImage =
    grid === 'dots'
      ? `radial-gradient(circle, var(--grid) ${Math.max(0.8, Math.min(1.4, zoom))}px, transparent 0)`
      : `linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px), linear-gradient(var(--grid-major) 1px, transparent 1px), linear-gradient(90deg, var(--grid-major) 1px, transparent 1px)`
  const bgSize = grid === 'dots' ? `${gs}px ${gs}px` : `${gs}px ${gs}px, ${gs}px ${gs}px, ${major}px ${major}px, ${major}px ${major}px`
  const bgPos = grid === 'dots' ? `${x - gs / 2}px ${y - gs / 2}px` : Array(4).fill(`${x}px ${y}px`).join(', ')

  const cursor = spaceDown ? 'grab' : (CURSORS[tool] ?? 'crosshair')

  return (
    <div
      ref={ref}
      className="canvas-root absolute inset-0 overflow-hidden touch-none select-none"
      style={{
        cursor,
        backgroundImage: showGrid ? bgImage : undefined,
        backgroundSize: showGrid ? bgSize : undefined,
        backgroundPosition: showGrid ? bgPos : undefined,
      }}
    >
      <svg className="scene-svg absolute inset-0" width={size.w} height={size.h}>
        <defs>
          <filter id="reinvert">
            <feColorMatrix type="matrix" values="-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0" />
            <feColorMatrix type="hueRotate" values="180" />
          </filter>
        </defs>
        <g transform={`translate(${x} ${y}) scale(${zoom})`}>
          {hasMind && <MindLinks els={elements} ids={visible} />}
          {visible.map((id) => {
            const el = elements[id]
            const editingField = editing?.id === id ? editKey(editing.field) : null
            return (
              <g key={id} opacity={eraseSet.has(id) ? 0.25 : 1}>
                <ElementView el={el} els={elements} mode="live" selected={selSet.has(id) && selection.length === 1} logic={logic} editingField={editingField} />
              </g>
            )
          })}
          {draft && draft.points.length > 1 && (
            <path
              d={freehandPath(
                draft.points.map(([px, py, pr]) => [px, py, pr]),
                draft.highlighter ? Math.max(useBoard.getState().style.strokeWidth, 4) * 2 : useBoard.getState().style.strokeWidth,
                draft.highlighter,
              )}
              fill={draft.highlighter && useBoard.getState().style.stroke === '#1e1e24' ? '#FFD43B' : useBoard.getState().style.stroke}
              opacity={draft.highlighter ? 0.45 : 1}
            />
          )}
        </g>
      </svg>
      <Overlay />
      <InlineEditor containerRef={ref} />
    </div>
  )
}
