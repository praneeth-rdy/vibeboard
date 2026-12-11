import { useEffect, type RefObject } from 'react'
import type { ConnectorEl, El, EditField, LogicEl, Pt, Rect, ShapeKind } from '../model/types'
import { cloneElements, elementsInRect, expandGroups, getState, translateEl, type Tool } from '../model/store'
import {
  createConnector,
  createFrame,
  createHabit,
  createLogic,
  nextLogicLabel,
  createMindNode,
  createShape,
  createSticky,
  createTable,
  createText,
  createTodo,
  isAutoHeight,
  isAutoSized,
  layoutWidget,
} from '../model/factory'
import { center, getBounds, rectFromPts, rotatePt, unionRects } from '../model/geometry'
import { clampZoom, markLanding, screenToWorld, useUi, zoomAt } from './ui'
import { runWidgetAction } from '../model/commands'

const SHAPE_TOOLS: Partial<Record<Tool, ShapeKind>> = {
  rect: 'rect',
  rounded: 'rounded',
  ellipse: 'ellipse',
  diamond: 'diamond',
  triangle: 'triangle',
  hexagon: 'hexagon',
  parallelogram: 'parallelogram',
  cylinder: 'cylinder',
  cloud: 'cloud',
  star: 'star',
}

export type HandleDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

type Drag =
  | { kind: 'pan'; start: Pt; vp: { x: number; y: number } }
  | { kind: 'move'; start: Pt; orig: Map<string, El>; moved: boolean; dup: boolean }
  | { kind: 'marquee'; start: Pt; additive: string[] }
  | { kind: 'create'; id: string; start: Pt; tool: Tool }
  | { kind: 'connector'; id: string; start: Pt }
  | { kind: 'conn-handle'; id: string; which: 'start' | 'end' | 'mid'; orig: ConnectorEl }
  | { kind: 'resize'; dir: HandleDir; orig: Map<string, El>; box: Rect; start: Pt }
  | { kind: 'rotate'; id: string; orig: El; c: Pt }
  | { kind: 'draw'; origin: Pt }
  | { kind: 'erase' }
  | { kind: 'laser' }
  | { kind: 'pinch' }

export function parseEditField(key: string): EditField {
  if (key === 'text') return { kind: 'text' }
  if (key === 'title') return { kind: 'title' }
  const [k, a, b] = key.split(':')
  if (k === 'item') return { kind: 'item', itemId: a }
  if (k === 'habit') return { kind: 'habit', index: Number(a) }
  if (k === 'col') return { kind: 'col', colId: a, part: b === 'dtype' ? 'dtype' : 'name' }
  return { kind: 'text' }
}

export function editKey(f: EditField): string {
  switch (f.kind) {
    case 'text':
    case 'title':
      return f.kind
    case 'item':
      return `item:${f.itemId}`
    case 'habit':
      return `habit:${f.index}`
    case 'col':
      return `col:${f.colId}:${f.part}`
  }
}

const bindable = (el: El | undefined) => !!el && el.type !== 'connector' && el.type !== 'freedraw'

/** Topmost element id under a client point (uses the browser's SVG hit-testing). */
function elementAt(clientX: number, clientY: number, exclude?: Set<string>): string | null {
  for (const node of document.elementsFromPoint(clientX, clientY)) {
    const g = (node as Element).closest?.('[data-el]') as SVGGElement | null
    if (!g) continue
    const id = g.dataset.el!
    if (exclude?.has(id)) continue
    return id
  }
  return null
}

function bindTargetAt(clientX: number, clientY: number, exclude: Set<string>) {
  const id = elementAt(clientX, clientY, exclude)
  const el = id ? getState().elements[id] : undefined
  return bindable(el) ? id : null
}

function defaultEditField(el: El): EditField | null {
  switch (el.type) {
    case 'shape':
    case 'text':
    case 'sticky':
    case 'connector':
    case 'mindnode':
      return { kind: 'text' }
    case 'frame':
    case 'todo':
    case 'habit':
    case 'table':
      return { kind: 'title' }
    default:
      return null
  }
}

export function useCanvasInput(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    let drag: Drag | null = null
    const pointers = new Map<number, Pt>()
    let pinch: { dist: number; mid: Pt; zoom: number; vp: { x: number; y: number } } | null = null

    const local = (e: { clientX: number; clientY: number }): Pt => {
      const r = root.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const world = (e: { clientX: number; clientY: number }) => screenToWorld(local(e), getState().viewport)

    const finishTool = () => {
      const st = getState()
      if (!st.toolLocked) st.setTool('select')
    }

    /* ---------------- pointer down ---------------- */
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element
      if (target.closest('[data-ui]')) return // floating UI
      if (target.closest('textarea, input')) return
      // stop the browser moving focus to the canvas, which would blur a freshly opened text editor
      e.preventDefault()
      const st = getState()
      if (st.editing) {
        // let the editor's blur commit first
        ;(document.activeElement as HTMLElement | null)?.blur?.()
      }
      root.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, local(e))
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        const vp = getState().viewport
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, zoom: vp.zoom, vp: { x: vp.x, y: vp.y } }
        // cancel any single-pointer drag in progress
        if (drag?.kind === 'draw') useUi.getState().set({ draft: null })
        drag = { kind: 'pinch' }
        return
      }
      const p = world(e)
      const ui = useUi.getState()

      if (e.button === 1 || st.tool === 'hand' || ui.spaceDown) {
        drag = { kind: 'pan', start: local(e), vp: { x: st.viewport.x, y: st.viewport.y } }
        root.style.cursor = 'grabbing'
        return
      }
      if (e.button !== 0) return

      const tool = st.tool

      // handles on the selection overlay
      const handle = (target.closest('[data-handle]') as HTMLElement | null)?.dataset.handle
      if (handle && tool === 'select') {
        const sel = st.selection.map((id) => st.elements[id]).filter(Boolean)
        if (handle.startsWith('conn-')) {
          const c = sel[0] as ConnectorEl
          st.checkpoint()
          drag = { kind: 'conn-handle', id: c.id, which: handle.slice(5) as 'start' | 'end' | 'mid', orig: c }
          return
        }
        if (handle === 'rotate') {
          const el = sel[0]
          st.checkpoint()
          drag = { kind: 'rotate', id: el.id, orig: el, c: center(el) }
          return
        }
        const box = unionRects(sel.map((el) => (sel.length === 1 && el.type !== 'connector' ? { x: el.x, y: el.y, w: el.w, h: el.h } : getBounds(el, st.elements))))!
        st.checkpoint()
        drag = { kind: 'resize', dir: handle as HandleDir, orig: new Map(sel.map((el) => [el.id, el])), box, start: p }
        return
      }

      if (tool === 'select') {
        const actionEl = target.closest('[data-action]') as HTMLElement | null
        const hitId = elementAt(e.clientX, e.clientY)
        if (actionEl && hitId) {
          runWidgetAction(hitId, actionEl.dataset.action!)
          if (!st.selection.includes(hitId)) st.setSelection([hitId])
          return
        }
        if (hitId) {
          let sel = st.selection
          if (e.shiftKey) {
            sel = sel.includes(hitId) ? sel.filter((id) => !expandGroups([hitId]).includes(id)) : expandGroups([...sel, hitId])
            st.setSelection(sel)
          } else if (!sel.includes(hitId)) {
            sel = expandGroups([hitId])
            st.setSelection(sel)
          }
          const movable = sel.map((id) => getState().elements[id]).filter((el) => el && !el.locked)
          if (movable.length) {
            drag = { kind: 'move', start: p, orig: new Map(movable.map((el) => [el.id, el])), moved: false, dup: e.altKey }
          }
          return
        }
        if (!e.shiftKey) st.setSelection([])
        drag = { kind: 'marquee', start: p, additive: e.shiftKey ? st.selection : [] }
        return
      }

      if (tool === 'eraser') {
        drag = { kind: 'erase' }
        eraseAt(e)
        return
      }
      if (tool === 'laser') {
        drag = { kind: 'laser' }
        useUi.getState().set({ laser: [{ ...p, t: performance.now() }] })
        return
      }
      if (tool === 'pen' || tool === 'highlighter') {
        drag = { kind: 'draw', origin: p }
        useUi.getState().set({ draft: { points: [[p.x, p.y, e.pressure || 0.5]], highlighter: tool === 'highlighter' } })
        return
      }

      const style = st.style
      const kind = SHAPE_TOOLS[tool]
      if (kind || tool === 'frame') {
        const el = kind ? createShape(kind, p.x, p.y, 1, 1, style) : createFrame(p.x, p.y, 1, 1)
        st.checkpoint()
        st.mutate((d) => {
          d.elements[el.id] = el
          if (el.type === 'frame') d.order.unshift(el.id)
          else d.order.push(el.id)
        }, { history: false })
        st.setSelection([el.id])
        drag = { kind: 'create', id: el.id, start: p, tool }
        return
      }
      if (tool === 'arrow' || tool === 'line') {
        const c = createConnector(p, p, { ...style, fill: 'transparent' }, tool === 'arrow')
        const b = bindTargetAt(e.clientX, e.clientY, new Set())
        if (b) c.start = { id: b }
        st.checkpoint()
        st.mutate((d) => {
          d.elements[c.id] = c
          d.order.push(c.id)
        }, { history: false })
        drag = { kind: 'connector', id: c.id, start: p }
        return
      }

      // click-to-place tools
      let el: El | null = null
      switch (tool) {
        case 'text':
          el = createText(p.x, p.y - style.fontSize * 0.7, '', style)
          break
        case 'sticky':
          el = createSticky(p.x - 100, p.y - 100, st.stickyColor, style)
          break
        case 'todo':
          el = createTodo(p.x - 140, p.y - 40, style)
          break
        case 'habit':
          el = createHabit(p.x - 200, p.y - 60, style)
          break
        case 'table':
          el = createTable(p.x - 120, p.y - 40, style)
          break
        case 'mindmap':
          el = createMindNode(p.x, p.y, 'Central idea', style)
          el.x -= el.w / 2
          el.y -= el.h / 2
          break
        case 'logic':
          el = createLogic(p.x - 40, p.y - 28, st.logicGate, style, nextLogicLabel(st.logicGate, Object.values(st.elements) as LogicEl[]))
          break
      }
      if (el) {
        if (el.type === 'sticky') markLanding(el.id)
        st.addElements([el])
        finishTool()
        const f = el.type === 'text' || el.type === 'sticky' || el.type === 'mindnode' ? defaultEditField(el) : null
        if (f) getState().setEditing({ id: el.id, field: f })
      }
    }

    /* ---------------- pointer move ---------------- */
    const onMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, local(e))
      const p = world(e)
      useUi.getState().set({ cursorWorld: p })
      if (!drag) return
      const st = getState()

      switch (drag.kind) {
        case 'pinch': {
          if (pointers.size < 2 || !pinch) return
          const [a, b] = [...pointers.values()]
          const d = Math.hypot(a.x - b.x, a.y - b.y)
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          const z = clampZoom((pinch.zoom * d) / pinch.dist)
          const k = z / pinch.zoom
          st.setViewport({ zoom: z, x: mid.x - (pinch.mid.x - pinch.vp.x) * k, y: mid.y - (pinch.mid.y - pinch.vp.y) * k })
          return
        }
        case 'pan': {
          const l = local(e)
          st.setViewport({ x: drag.vp.x + l.x - drag.start.x, y: drag.vp.y + l.y - drag.start.y })
          return
        }
        case 'move': {
          let dx = p.x - drag.start.x
          let dy = p.y - drag.start.y
          if (!drag.moved && Math.hypot(dx, dy) * st.viewport.zoom < 3) return
          if (!drag.moved) {
            st.checkpoint()
            drag.moved = true
            if (drag.dup) {
              const clones = cloneElements([...drag.orig.values()])
              st.mutate((d) => {
                for (const c of clones) {
                  d.elements[c.id] = c
                  d.order.push(c.id)
                }
              }, { history: false })
              drag.orig = new Map(clones.map((c) => [c.id, c]))
              st.setSelection(clones.map((c) => c.id))
            }
          }
          if (e.shiftKey) {
            if (Math.abs(dx) > Math.abs(dy)) dy = 0
            else dx = 0
          }
          const snapped = snapMove(drag.orig, dx, dy, e.metaKey || e.ctrlKey)
          dx = snapped.dx
          dy = snapped.dy
          const orig = drag.orig
          st.mutate((d) => {
            for (const [id, o] of orig) {
              const el = d.elements[id]
              if (!el) continue
              if (el.type === 'connector' && o.type === 'connector') {
                el.points = o.points.map((q) => ({ x: q.x + dx, y: q.y + dy }))
              } else {
                el.x = o.x + dx
                el.y = o.y + dy
              }
            }
          }, { history: false })
          return
        }
        case 'marquee': {
          const r = rectFromPts([drag.start, p])
          useUi.getState().set({ marquee: r })
          const ids = elementsInRect(r, true).filter((id) => !(getState().elements[id].type === 'frame' && !containsFully(r, id)))
          st.setSelection(expandGroups([...new Set([...drag.additive, ...ids])]))
          return
        }
        case 'create': {
          let { x: sx, y: sy } = drag.start
          let w = p.x - sx
          let h = p.y - sy
          if (e.shiftKey) {
            const m = Math.max(Math.abs(w), Math.abs(h))
            w = Math.sign(w || 1) * m
            h = Math.sign(h || 1) * m
          }
          if (e.altKey) {
            sx -= w
            sy -= h
            w *= 2
            h *= 2
          }
          const id = drag.id
          st.mutate((d) => {
            const el = d.elements[id]
            el.x = Math.min(sx, sx + w)
            el.y = Math.min(sy, sy + h)
            el.w = Math.abs(w)
            el.h = Math.abs(h)
          }, { history: false })
          return
        }
        case 'connector': {
          const id = drag.id
          const target = bindTargetAt(e.clientX, e.clientY, new Set([id]))
          useUi.getState().set({ bindTarget: target })
          let end = p
          if (e.shiftKey) end = snapAngle(drag.start, p)
          st.mutate((d) => {
            const c = d.elements[id] as ConnectorEl
            c.points[c.points.length - 1] = end
          }, { history: false })
          return
        }
        case 'conn-handle': {
          const { id, which, orig } = drag
          if (which === 'mid') {
            st.mutate((d) => {
              const c = d.elements[id] as ConnectorEl
              const pts = orig.points.map((q) => ({ ...q }))
              if (pts.length === 2) pts.splice(1, 0, p)
              else pts[Math.floor(pts.length / 2)] = p
              c.points = pts
              if (c.routing === 'elbow') c.routing = 'curve'
            }, { history: false })
            return
          }
          const target = bindTargetAt(e.clientX, e.clientY, new Set([id]))
          useUi.getState().set({ bindTarget: target })
          st.mutate((d) => {
            const c = d.elements[id] as ConnectorEl
            if (which === 'start') {
              c.points[0] = p
              c.start = undefined
            } else {
              c.points[c.points.length - 1] = p
              c.end = undefined
            }
          }, { history: false })
          return
        }
        case 'resize':
          doResize(drag, p, e.shiftKey, e.altKey)
          return
        case 'rotate': {
          const { id, c } = drag
          let a = Math.atan2(p.y - c.y, p.x - c.x) + Math.PI / 2
          if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12)
          st.mutate((d) => {
            d.elements[id].rotation = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
          }, { history: false })
          return
        }
        case 'draw': {
          const ui = useUi.getState()
          if (!ui.draft) return
          const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e]
          const pts = [...ui.draft.points]
          for (const ce of evs.length ? evs : [e]) {
            const q = world(ce)
            pts.push([q.x, q.y, ce.pressure || 0.5])
          }
          ui.set({ draft: { ...ui.draft, points: pts } })
          return
        }
        case 'erase':
          eraseAt(e)
          return
        case 'laser': {
          const ui = useUi.getState()
          ui.set({ laser: [...ui.laser.filter((q) => performance.now() - q.t < 700), { ...p, t: performance.now() }] })
          return
        }
      }
    }

    const eraseAt = (e: PointerEvent) => {
      const id = elementAt(e.clientX, e.clientY)
      const ui = useUi.getState()
      if (id && !ui.erasing.includes(id) && !getState().elements[id]?.locked) ui.set({ erasing: [...ui.erasing, id] })
    }

    /* ---------------- pointer up ---------------- */
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      if (drag?.kind === 'pinch') {
        if (pointers.size < 2) {
          pinch = null
          drag = null
        }
        return
      }
      root.style.cursor = ''
      const st = getState()
      const ui = useUi.getState()
      const d = drag
      drag = null
      if (!d) return
      switch (d.kind) {
        case 'marquee':
          ui.set({ marquee: null })
          return
        case 'move':
          ui.set({ guides: [] })
          return
        case 'create': {
          const el = st.elements[d.id]
          if (el && el.w < 6 && el.h < 6) {
            const w = el.type === 'frame' ? 480 : d.tool === 'ellipse' || d.tool === 'diamond' || d.tool === 'star' ? 140 : 160
            const h = el.type === 'frame' ? 320 : d.tool === 'ellipse' || d.tool === 'diamond' || d.tool === 'star' ? 140 : 100
            st.mutate((dr) => {
              const x = dr.elements[d.id]
              x.x = d.start.x - w / 2
              x.y = d.start.y - h / 2
              x.w = w
              x.h = h
            }, { history: false })
          }
          finishTool()
          return
        }
        case 'connector': {
          const c = st.elements[d.id] as ConnectorEl | undefined
          ui.set({ bindTarget: null })
          if (!c) return
          const [a, b] = [c.points[0], c.points[c.points.length - 1]]
          if (Math.hypot(a.x - b.x, a.y - b.y) * st.viewport.zoom < 6) {
            st.mutate((dr) => {
              delete dr.elements[d.id]
              dr.order = dr.order.filter((x) => x !== d.id)
            }, { history: false })
            return
          }
          const target = bindTargetAt(e.clientX, e.clientY, new Set([d.id]))
          if (target && target !== c.start?.id) {
            st.mutate((dr) => {
              ;(dr.elements[d.id] as ConnectorEl).end = { id: target }
            }, { history: false })
          }
          st.setSelection([d.id])
          finishTool()
          return
        }
        case 'conn-handle': {
          ui.set({ bindTarget: null })
          if (d.which === 'mid') return
          const target = bindTargetAt(e.clientX, e.clientY, new Set([d.id]))
          if (target) {
            st.mutate((dr) => {
              const c = dr.elements[d.id] as ConnectorEl
              if (d.which === 'start') c.start = { id: target }
              else c.end = { id: target }
            }, { history: false })
          }
          return
        }
        case 'draw': {
          const draft = ui.draft
          ui.set({ draft: null })
          if (!draft || draft.points.length < 2) return
          const pts = draft.points
          const r = rectFromPts(pts.map(([x, y]) => ({ x, y })))
          const style = st.style
          const el: El = {
            id: crypto.randomUUID().slice(0, 10),
            type: 'freedraw',
            x: r.x,
            y: r.y,
            w: Math.max(r.w, 1),
            h: Math.max(r.h, 1),
            rotation: 0,
            groupIds: [],
            style: { ...style, stroke: draft.highlighter && style.stroke === '#1e1e24' ? '#F1D36B' : style.stroke, strokeWidth: draft.highlighter ? Math.max(style.strokeWidth, 4) * 2 : style.strokeWidth },
            points: pts.map(([x, y, pr]) => [x - r.x, y - r.y, pr]),
            highlighter: draft.highlighter,
          }
          st.addElements([el], false)
          return
        }
        case 'erase': {
          const ids = ui.erasing
          ui.set({ erasing: [] })
          if (ids.length) {
            st.setSelection(ids)
            st.deleteSelection()
          }
          return
        }
        case 'laser':
          return
        case 'resize':
        case 'rotate':
        case 'pan':
          return
      }
    }

    /* ---------------- double click ---------------- */
    const onDblClick = (e: MouseEvent) => {
      const target = e.target as Element
      if (target.closest('[data-ui], textarea, input')) return
      const st = getState()
      if (st.tool !== 'select') return
      const id = elementAt(e.clientX, e.clientY)
      if (id) {
        const el = st.elements[id]
        if (el.locked) return
        const key = (target.closest('[data-edit]') as HTMLElement | null)?.dataset.edit
        const field = key ? parseEditField(key) : defaultEditField(el)
        if (field) {
          st.setSelection([id])
          st.setEditing({ id, field })
        }
        return
      }
      const p = world(e)
      const t = createText(p.x, p.y - st.style.fontSize * 0.7, '', st.style)
      st.addElements([t])
      st.setEditing({ id: t.id, field: { kind: 'text' } })
    }

    /* ---------------- wheel ---------------- */
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('[data-ui]')) return
      e.preventDefault()
      const st = getState()
      const l = local(e)
      if (e.ctrlKey || e.metaKey) {
        // pinch-zoom on trackpads arrives as ctrl+wheel
        const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025) * (e.ctrlKey && !e.metaKey ? 2.5 : 1))
        zoomAt(l, st.viewport.zoom * factor)
      } else {
        const k = e.deltaMode === 1 ? 20 : 1
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
        st.setViewport({ x: st.viewport.x - dx * k, y: st.viewport.y - dy * k })
      }
    }

    root.addEventListener('pointerdown', onDown)
    root.addEventListener('pointermove', onMove)
    root.addEventListener('pointerup', onUp)
    root.addEventListener('pointercancel', onUp)
    root.addEventListener('dblclick', onDblClick)
    root.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      root.removeEventListener('pointerdown', onDown)
      root.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerup', onUp)
      root.removeEventListener('pointercancel', onUp)
      root.removeEventListener('dblclick', onDblClick)
      root.removeEventListener('wheel', onWheel)
    }
  }, [ref])
}

function containsFully(r: Rect, id: string) {
  const el = getState().elements[id]
  return r.x <= el.x && r.y <= el.y && r.x + r.w >= el.x + el.w && r.y + r.h >= el.y + el.h
}

function snapAngle(a: Pt, b: Pt): Pt {
  const ang = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 12)) * (Math.PI / 12)
  const d = Math.hypot(b.x - a.x, b.y - a.y)
  return { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d }
}

const GRID = 20

/** Grid snapping (when enabled) and alignment guides against nearby elements. */
function snapMove(orig: Map<string, El>, dx: number, dy: number, disable: boolean) {
  const st = getState()
  const ui = useUi.getState()
  if (disable) {
    ui.set({ guides: [] })
    return { dx, dy }
  }
  const map = st.elements
  const moving = unionRects([...orig.values()].map((el) => getBounds(el, map)))
  if (!moving) return { dx, dy }
  const box = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h }
  if (st.settings.snap) {
    ui.set({ guides: [] })
    return { dx: dx + Math.round(box.x / GRID) * GRID - box.x, dy: dy + Math.round(box.y / GRID) * GRID - box.y }
  }
  const th = 6 / st.viewport.zoom
  const xs = [box.x, box.x + box.w / 2, box.x + box.w]
  const ys = [box.y, box.y + box.h / 2, box.y + box.h]
  let bestX: { d: number; v: number } | null = null
  let bestY: { d: number; v: number } | null = null
  let n = 0
  for (const id of st.order) {
    if (orig.has(id)) continue
    const el = map[id]
    if (el.type === 'connector' || el.type === 'freedraw') continue
    const b = getBounds(el, map)
    if (Math.abs(b.x - box.x) > 2000 / st.viewport.zoom || Math.abs(b.y - box.y) > 2000 / st.viewport.zoom) continue
    if (++n > 400) break
    for (const tx of [b.x, b.x + b.w / 2, b.x + b.w])
      for (const x of xs) {
        const d = tx - x
        if (Math.abs(d) < th && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, v: tx }
      }
    for (const ty of [b.y, b.y + b.h / 2, b.y + b.h])
      for (const y of ys) {
        const d = ty - y
        if (Math.abs(d) < th && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, v: ty }
      }
  }
  const guides: { x?: number; y?: number }[] = []
  if (bestX) {
    dx += bestX.d
    guides.push({ x: bestX.v })
  }
  if (bestY) {
    dy += bestY.d
    guides.push({ y: bestY.v })
  }
  ui.set({ guides })
  return { dx, dy }
}

function doResize(drag: Extract<Drag, { kind: 'resize' }>, p: Pt, keepRatio: boolean, fromCenter: boolean) {
  const st = getState()
  const { dir, orig } = drag
  const els = [...orig.values()]

  // single, possibly-rotated element: resize in its local frame
  if (els.length === 1 && els[0].type !== 'connector') {
    const o = els[0]
    const c = center(o)
    const lp = rotatePt(p, c, -o.rotation) // pointer in local (unrotated) space
    let x0 = o.x
    let y0 = o.y
    let x1 = o.x + o.w
    let y1 = o.y + o.h
    if (dir.includes('w')) x0 = lp.x
    if (dir.includes('e')) x1 = lp.x
    if (dir.includes('n')) y0 = lp.y
    if (dir.includes('s')) y1 = lp.y
    if (fromCenter) {
      if (dir.includes('w')) x1 = o.x + o.w + (o.x - x0)
      if (dir.includes('e')) x0 = o.x - (x1 - (o.x + o.w))
      if (dir.includes('n')) y1 = o.y + o.h + (o.y - y0)
      if (dir.includes('s')) y0 = o.y - (y1 - (o.y + o.h))
    }
    let w = Math.max(8, Math.abs(x1 - x0))
    let h = Math.max(8, Math.abs(y1 - y0))
    const ratioLocked = keepRatio || o.type === 'image' || o.type === 'text'
    if (ratioLocked && dir.length === 2) {
      const k = Math.max(w / o.w, h / o.h)
      w = o.w * k
      h = o.h * k
      if (dir.includes('w')) x0 = x1 - w
      else x1 = x0 + w
      if (dir.includes('n')) y0 = y1 - h
      else y1 = y0 + h
    }
    const nx = Math.min(x0, x1)
    const ny = Math.min(y0, y1)
    // keep the opposite corner fixed in world space under rotation
    const newCenterLocal = { x: nx + w / 2, y: ny + h / 2 }
    const newCenter = rotatePt(newCenterLocal, c, o.rotation)
    st.mutate((d) => {
      const el = d.elements[o.id]
      if (o.type === 'text' && el.type === 'text') {
        const k = h / o.h
        el.style.fontSize = Math.max(6, o.style.fontSize * k)
        layoutWidget(el)
        el.x = newCenter.x - el.w / 2
        el.y = newCenter.y - el.h / 2
        return
      }
      el.w = isAutoSized(o) ? o.w : w
      el.h = isAutoHeight(o) ? o.h : h
      if (el.type === 'freedraw' && o.type === 'freedraw') {
        const sx = w / o.w
        const sy = h / o.h
        el.points = o.points.map(([px, py, pr]) => [px * sx, py * sy, pr])
      }
      layoutWidget(el)
      el.x = newCenter.x - el.w / 2
      el.y = newCenter.y - el.h / 2
    }, { history: false })
    return
  }

  // multi-selection: scale everything relative to the bounding box
  const b = drag.box
  let x0 = b.x
  let y0 = b.y
  let x1 = b.x + b.w
  let y1 = b.y + b.h
  if (dir.includes('w')) x0 = Math.min(p.x, x1 - 8)
  if (dir.includes('e')) x1 = Math.max(p.x, x0 + 8)
  if (dir.includes('n')) y0 = Math.min(p.y, y1 - 8)
  if (dir.includes('s')) y1 = Math.max(p.y, y0 + 8)
  let sx = (x1 - x0) / (b.w || 1)
  let sy = (y1 - y0) / (b.h || 1)
  if (keepRatio || dir.length === 2) {
    const k = Math.max(sx, sy)
    sx = sy = k
    if (dir.includes('w')) x0 = x1 - b.w * k
    if (dir.includes('n')) y0 = y1 - b.h * k
  }
  const mapX = (x: number) => x0 + (x - b.x) * sx
  const mapY = (y: number) => y0 + (y - b.y) * sy
  st.mutate((d) => {
    for (const o of els) {
      const el = d.elements[o.id]
      if (el.type === 'connector' && o.type === 'connector') {
        el.points = o.points.map((q) => ({ x: mapX(q.x), y: mapY(q.y) }))
        continue
      }
      el.x = mapX(o.x)
      el.y = mapY(o.y)
      if (!isAutoSized(o)) el.w = Math.max(4, o.w * sx)
      if (!isAutoHeight(o)) el.h = Math.max(4, o.h * sy)
      if (el.type === 'freedraw' && o.type === 'freedraw') el.points = o.points.map(([px, py, pr]) => [px * sx, py * sy, pr])
      if (el.type === 'text') {
        el.style.fontSize = Math.max(6, o.style.fontSize * Math.min(sx, sy))
        layoutWidget(el)
      }
      if (el.type === 'todo' || el.type === 'table') layoutWidget(el)
    }
  }, { history: false })
}

export { translateEl }
