import { create } from 'zustand'
import { produce } from 'immer'
import type { BoardSettings, EditField, El, Scene, Style, Viewport } from './types'
import { defaultStyle, layoutWidget, uid } from './factory'
import { getBounds, rectsIntersect } from './geometry'

export type Tool =
  | 'select'
  | 'hand'
  | 'rect'
  | 'rounded'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'hexagon'
  | 'parallelogram'
  | 'cylinder'
  | 'cloud'
  | 'star'
  | 'arrow'
  | 'line'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'laser'
  | 'text'
  | 'sticky'
  | 'todo'
  | 'habit'
  | 'table'
  | 'mindmap'
  | 'logic'
  | 'frame'

export interface Editing {
  id: string
  field: EditField
}

interface HistoryEntry extends Scene {}

export interface BoardState extends Scene {
  boardId: string | null
  name: string
  viewport: Viewport
  settings: BoardSettings
  selection: string[]
  tool: Tool
  toolLocked: boolean
  /** last used of pen / highlighter / laser */
  lastDraw: Tool
  logicGate: import('./types').Gate
  stickyColor: string
  editing: Editing | null
  style: Style
  past: HistoryEntry[]
  future: HistoryEntry[]
  /** bumps when fonts load so text gets re-measured */
  fontEpoch: number
  /** increments on every scene change (used by autosave) */
  rev: number

  load(doc: { id: string; name: string } & Scene & { viewport: Viewport; settings: BoardSettings }): void
  setViewport(v: Partial<Viewport>): void
  setSettings(s: Partial<BoardSettings>): void
  setTool(t: Tool): void
  setSelection(ids: string[]): void
  setEditing(e: Editing | null): void
  setStyle(s: Partial<Style>): void
  setName(n: string): void

  /** Mutate the scene. Pushes an undo entry unless `history: false`. */
  mutate(fn: (scene: Scene) => void, opts?: { history?: boolean }): void
  /** Push current scene to undo stack (use before a series of non-history mutations). */
  checkpoint(): void
  undo(): void
  redo(): void

  addElements(els: El[], select?: boolean): void
  updateElement(id: string, fn: (el: El) => void, opts?: { history?: boolean }): void
  deleteSelection(): void
}

const MAX_HISTORY = 200

export const useBoard = create<BoardState>((set, get) => ({
  boardId: null,
  name: '',
  elements: {},
  order: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  settings: { grid: 'dots', snap: false },
  selection: [],
  tool: 'select',
  toolLocked: false,
  lastDraw: 'pen',
  logicGate: 'AND',
  stickyColor: '#F7E9A8',
  editing: null,
  style: defaultStyle(),
  past: [],
  future: [],
  fontEpoch: 0,
  rev: 0,

  load(doc) {
    set({
      boardId: doc.id,
      name: doc.name,
      elements: doc.elements,
      order: doc.order,
      viewport: doc.viewport,
      settings: doc.settings,
      selection: [],
      editing: null,
      past: [],
      future: [],
      tool: 'select',
      rev: 0,
    })
  },
  setViewport(v) {
    set((s) => ({ viewport: { ...s.viewport, ...v } }))
  },
  setSettings(v) {
    set((s) => ({ settings: { ...s.settings, ...v }, rev: s.rev + 1 }))
  },
  setTool(tool) {
    const draw = tool === 'pen' || tool === 'highlighter' || tool === 'laser'
    set({ tool, editing: null, selection: tool === 'select' ? get().selection : [], ...(draw ? { lastDraw: tool } : {}) })
  },
  setSelection(selection) {
    set({ selection })
  },
  setEditing(editing) {
    set({ editing })
  },
  setStyle(s) {
    set((st) => ({ style: { ...st.style, ...s } }))
  },
  setName(name) {
    set((s) => ({ name, rev: s.rev + 1 }))
  },

  checkpoint() {
    const { elements, order, past } = get()
    set({ past: [...past.slice(-MAX_HISTORY + 1), { elements, order }], future: [] })
  },
  mutate(fn, opts) {
    const { elements, order } = get()
    const next = produce({ elements, order } as Scene, (d) => {
      fn(d)
    })
    if (next.elements === elements && next.order === order) return
    if (opts?.history !== false) get().checkpoint()
    set((s) => ({ elements: next.elements, order: next.order, rev: s.rev + 1 }))
  },
  undo() {
    const { past, future, elements, order } = get()
    const prev = past[past.length - 1]
    if (!prev) return
    set((s) => ({
      elements: prev.elements,
      order: prev.order,
      past: past.slice(0, -1),
      future: [...future, { elements, order }],
      selection: s.selection.filter((id) => prev.elements[id]),
      editing: null,
      rev: s.rev + 1,
    }))
  },
  redo() {
    const { past, future, elements, order } = get()
    const nxt = future[future.length - 1]
    if (!nxt) return
    set((s) => ({
      elements: nxt.elements,
      order: nxt.order,
      future: future.slice(0, -1),
      past: [...past, { elements, order }],
      selection: s.selection.filter((id) => nxt.elements[id]),
      editing: null,
      rev: s.rev + 1,
    }))
  },

  addElements(els, select = true) {
    get().mutate((d) => {
      for (const el of els) {
        d.elements[el.id] = el
        if (el.type === 'frame') d.order.unshift(el.id)
        else d.order.push(el.id)
      }
    })
    if (select) set({ selection: els.map((e) => e.id) })
  },
  updateElement(id, fn, opts) {
    get().mutate((d) => {
      const el = d.elements[id]
      if (!el) return
      fn(el)
      layoutWidget(el)
    }, opts)
  },
  deleteSelection() {
    const { selection, elements } = get()
    if (!selection.length) return
    const del = new Set(selection.filter((id) => !elements[id]?.locked))
    // mind-map: deleting a node deletes its subtree
    let grew = true
    while (grew) {
      grew = false
      for (const el of Object.values(elements)) {
        if (el.type === 'mindnode' && el.parentId && del.has(el.parentId) && !del.has(el.id)) {
          del.add(el.id)
          grew = true
        }
      }
    }
    get().mutate((d) => {
      for (const id of del) delete d.elements[id]
      d.order = d.order.filter((id) => !del.has(id))
      // unbind connectors pointing at deleted elements (keep them where they were drawn)
      for (const el of Object.values(d.elements)) {
        if (el.type !== 'connector') continue
        if (el.start && del.has(el.start.id)) el.start = undefined
        if (el.end && del.has(el.end.id)) el.end = undefined
      }
    })
    set({ selection: [], editing: null })
  },
}))

/* ---------------- helpers usable outside React ---------------- */

export const getState = () => useBoard.getState()

export function selectedElements(): El[] {
  const { selection, elements } = getState()
  return selection.map((id) => elements[id]).filter(Boolean)
}

/** Expand a selection to include whole groups. */
export function expandGroups(ids: string[]): string[] {
  const { elements } = getState()
  const groups = new Set<string>()
  for (const id of ids) {
    const g = elements[id]?.groupIds
    if (g?.length) groups.add(g[g.length - 1])
  }
  if (!groups.size) return ids
  const out = new Set(ids)
  for (const el of Object.values(elements)) if (el.groupIds.some((g) => groups.has(g))) out.add(el.id)
  return [...out]
}

export function elementsInRect(r: { x: number; y: number; w: number; h: number }, fully = true) {
  const { elements, order } = getState()
  return order.filter((id) => {
    const el = elements[id]
    const b = getBounds(el, elements)
    if (fully) return b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h
    return rectsIntersect(b, r)
  })
}

/** Deep clone elements with new ids, remapping bindings/parents/groups among them. */
export function cloneElements(els: El[], dx = 0, dy = 0): El[] {
  const idMap = new Map<string, string>()
  const groupMap = new Map<string, string>()
  for (const el of els) idMap.set(el.id, uid())
  return els.map((el) => {
    const c = structuredClone(el) as El
    c.id = idMap.get(el.id)!
    c.groupIds = c.groupIds.map((g) => {
      if (!groupMap.has(g)) groupMap.set(g, uid())
      return groupMap.get(g)!
    })
    if (c.type === 'connector') {
      c.points = c.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
      c.start = c.start && idMap.has(c.start.id) ? { id: idMap.get(c.start.id)! } : undefined
      c.end = c.end && idMap.has(c.end.id) ? { id: idMap.get(c.end.id)! } : undefined
    } else {
      c.x += dx
      c.y += dy
    }
    if (c.type === 'mindnode' && c.parentId) c.parentId = idMap.get(c.parentId)
    return c
  })
}

/** Move element(s) by delta (connectors move their free points). */
export function translateEl(el: El, dx: number, dy: number) {
  if (el.type === 'connector') {
    el.points = el.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
  } else {
    el.x += dx
    el.y += dy
  }
}
