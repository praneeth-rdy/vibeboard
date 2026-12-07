import type { El, HabitEl, MindNodeEl, Pt, Rect } from './types'
import { cloneElements, expandGroups, getState, selectedElements, translateEl } from './store'
import { MIND_COLORS, createMindNode, layoutWidget, todayISO, uid } from './factory'
import { getBounds, unionRects } from './geometry'
import { visibleWorldRect, zoomToRect } from '../canvas/ui'

export function selectAll() {
  const { order, setSelection } = getState()
  setSelection([...order])
}

export function duplicateSelection(offset = 24) {
  const sel = selectedElements()
  if (!sel.length) return
  const ids = new Set(sel.map((e) => e.id))
  // include mind-map subtrees of selected nodes
  const clones = cloneElements(
    getState().order.map((id) => getState().elements[id]).filter((e) => ids.has(e.id)),
    offset,
    offset,
  )
  getState().addElements(clones)
}

export function deleteSelection() {
  getState().deleteSelection()
}

export function groupSelection() {
  const sel = getState().selection
  if (sel.length < 2) return
  const g = uid()
  getState().mutate((d) => {
    for (const id of sel) d.elements[id].groupIds.push(g)
  })
}

export function ungroupSelection() {
  const sel = getState().selection
  getState().mutate((d) => {
    for (const id of sel) d.elements[id].groupIds.pop()
  })
}

export function toggleLock() {
  const sel = selectedElements()
  if (!sel.length) return
  const lock = !sel.every((e) => e.locked)
  getState().mutate((d) => {
    for (const e of sel) d.elements[e.id].locked = lock
  })
}

export function reorder(kind: 'front' | 'back' | 'forward' | 'backward') {
  const { selection } = getState()
  if (!selection.length) return
  const sel = new Set(selection)
  getState().mutate((d) => {
    const o = d.order
    if (kind === 'front') d.order = [...o.filter((id) => !sel.has(id)), ...o.filter((id) => sel.has(id))]
    else if (kind === 'back') d.order = [...o.filter((id) => sel.has(id)), ...o.filter((id) => !sel.has(id))]
    else if (kind === 'forward') {
      for (let i = o.length - 2; i >= 0; i--) if (sel.has(o[i]) && !sel.has(o[i + 1])) [o[i], o[i + 1]] = [o[i + 1], o[i]]
    } else {
      for (let i = 1; i < o.length; i++) if (sel.has(o[i]) && !sel.has(o[i - 1])) [o[i], o[i - 1]] = [o[i - 1], o[i]]
    }
  })
}

export type Align = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom'
export function align(kind: Align) {
  const sel = selectedElements().filter((e) => e.type !== 'connector')
  if (sel.length < 2) return
  const { elements } = getState()
  const bb = unionRects(sel.map((e) => getBounds(e, elements)))!
  getState().mutate((d) => {
    for (const e of sel) {
      const b = getBounds(e, elements)
      let dx = 0
      let dy = 0
      if (kind === 'left') dx = bb.x - b.x
      if (kind === 'right') dx = bb.x + bb.w - (b.x + b.w)
      if (kind === 'hcenter') dx = bb.x + bb.w / 2 - (b.x + b.w / 2)
      if (kind === 'top') dy = bb.y - b.y
      if (kind === 'bottom') dy = bb.y + bb.h - (b.y + b.h)
      if (kind === 'vcenter') dy = bb.y + bb.h / 2 - (b.y + b.h / 2)
      translateEl(d.elements[e.id], dx, dy)
    }
  })
}

export function distribute(axis: 'h' | 'v') {
  const sel = selectedElements().filter((e) => e.type !== 'connector')
  if (sel.length < 3) return
  const { elements } = getState()
  const items = sel.map((e) => ({ e, b: getBounds(e, elements) })).sort((a, b) => (axis === 'h' ? a.b.x - b.b.x : a.b.y - b.b.y))
  const first = items[0].b
  const last = items[items.length - 1].b
  const span = axis === 'h' ? last.x + last.w - first.x : last.y + last.h - first.y
  const total = items.reduce((s, i) => s + (axis === 'h' ? i.b.w : i.b.h), 0)
  const gap = (span - total) / (items.length - 1)
  let cur = axis === 'h' ? first.x : first.y
  getState().mutate((d) => {
    for (const { e, b } of items) {
      if (axis === 'h') translateEl(d.elements[e.id], cur - b.x, 0)
      else translateEl(d.elements[e.id], 0, cur - b.y)
      cur += (axis === 'h' ? b.w : b.h) + gap
    }
  })
}

export function nudge(dx: number, dy: number) {
  const sel = selectedElements().filter((e) => !e.locked)
  if (!sel.length) return
  getState().mutate((d) => {
    for (const e of sel) translateEl(d.elements[e.id], dx, dy)
  })
}

export function contentBounds(ids?: string[]) {
  const { elements, order } = getState()
  const list = (ids ?? order).map((id) => elements[id]).filter(Boolean)
  return unionRects(list.map((e) => getBounds(e, elements)))
}

export function zoomToFit() {
  zoomToRect(contentBounds(), 1)
}
export function zoomToSelection() {
  const { selection } = getState()
  if (selection.length) zoomToRect(contentBounds(selection), 4)
}

/** Place elements so their bounds are centred at `at` (defaults to viewport centre). */
export function placeElements(els: El[], at?: Pt): El[] {
  if (!els.length) return els
  const map = Object.fromEntries(els.map((e) => [e.id, e]))
  const bb = unionRects(els.map((e) => getBounds(e, map)))!
  const v = visibleWorldRect()
  const target = at ?? freeSpotNear({ x: v.x + v.w / 2, y: v.y + v.h / 2 }, bb.w, bb.h)
  const dx = target.x - (bb.x + bb.w / 2)
  const dy = target.y - (bb.y + bb.h / 2)
  for (const e of els) translateEl(e, dx, dy)
  return els
}

/** Centre of the nearest box of size w×h around `c` that doesn't overlap existing content. */
function freeSpotNear(c: Pt, w: number, h: number): Pt {
  const { elements, order } = getState()
  const boxes: Rect[] = []
  for (const id of order) {
    const e = elements[id]
    if (e && e.type !== 'connector') boxes.push(getBounds(e, elements))
  }
  if (!boxes.length) return c
  const GAP = 40
  const free = (p: Pt) => {
    const r = { x: p.x - w / 2 - GAP, y: p.y - h / 2 - GAP, w: w + GAP * 2, h: h + GAP * 2 }
    return !boxes.some((b) => r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y)
  }
  if (free(c)) return c
  // walk outward in rings, nearest candidates first
  const step = Math.max(80, Math.min(w, h) / 2)
  for (let ring = 1; ring <= 40; ring++) {
    const cands: Pt[] = []
    for (let i = -ring; i <= ring; i++)
      for (let j = -ring; j <= ring; j++)
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) cands.push({ x: c.x + i * step, y: c.y + j * step })
    cands.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))
    const hit = cands.find(free)
    if (hit) return hit
  }
  return c
}

/* ---------------- mind map ---------------- */

function mindRoot(id: string): MindNodeEl | undefined {
  const { elements } = getState()
  let n = elements[id] as MindNodeEl | undefined
  const seen = new Set<string>()
  while (n?.type === 'mindnode' && n.parentId && !seen.has(n.id)) {
    seen.add(n.id)
    const p = elements[n.parentId] as MindNodeEl | undefined
    if (p?.type !== 'mindnode') break
    n = p
  }
  return n?.type === 'mindnode' ? n : undefined
}

export function addMindChild(parentId: string, side?: 'left' | 'right') {
  const { elements, style } = getState()
  const parent = elements[parentId]
  if (parent?.type !== 'mindnode') return
  const siblings = Object.values(elements).filter((e) => e.type === 'mindnode' && e.parentId === parentId)
  const color = parent.parentId ? parent.style.stroke : MIND_COLORS[siblings.length % MIND_COLORS.length]
  const child = createMindNode(parent.x + parent.w + 60, parent.y, 'New idea', { ...style, stroke: color }, parentId)
  child.style.stroke = color
  child.style.fill = '#ffffff'
  if (!parent.parentId) child.side = side ?? (siblings.filter((s) => (s as MindNodeEl).side !== 'left').length > siblings.filter((s) => (s as MindNodeEl).side === 'left').length + 2 ? 'left' : 'right')
  else child.side = parent.side
  // layout orders siblings by y, so start the new node below its siblings on the same side
  const sameSide = siblings.filter((s) => ((s as MindNodeEl).side === 'left') === (child.side === 'left'))
  if (sameSide.length) child.y = Math.max(...sameSide.map((s) => s.y)) + 1
  getState().addElements([child])
  layoutMindmap(parentId)
  getState().setEditing({ id: child.id, field: { kind: 'text' } })
}

export function addMindSibling(id: string) {
  const n = getState().elements[id]
  if (n?.type !== 'mindnode' || !n.parentId) return
  addMindChild(n.parentId, n.side)
}

const H_GAP = 64
const V_GAP = 14

/** Tidy horizontal tree layout for the mind map containing `id`. */
export function layoutMindmap(id: string) {
  const root = mindRoot(id)
  if (!root) return
  const { elements } = getState()
  const children = new Map<string, MindNodeEl[]>()
  for (const e of Object.values(elements)) {
    if (e.type === 'mindnode' && e.parentId) {
      const l = children.get(e.parentId) ?? []
      l.push(e)
      children.set(e.parentId, l)
    }
  }
  for (const l of children.values()) l.sort((a, b) => a.y - b.y)
  const heightCache = new Map<string, number>()
  const subtreeH = (n: MindNodeEl): number => {
    if (heightCache.has(n.id)) return heightCache.get(n.id)!
    const kids = children.get(n.id) ?? []
    const h = Math.max(n.h, kids.reduce((s, k) => s + subtreeH(k), 0) + V_GAP * Math.max(0, kids.length - 1))
    heightCache.set(n.id, h)
    return h
  }
  const pos = new Map<string, Pt>()
  const place = (n: MindNodeEl, x: number, cy: number, dir: 1 | -1, kids: MindNodeEl[]) => {
    const total = kids.reduce((s, k) => s + subtreeH(k), 0) + V_GAP * Math.max(0, kids.length - 1)
    let y = cy - total / 2
    for (const k of kids) {
      const h = subtreeH(k)
      const kx = dir === 1 ? x + n.w + H_GAP : x - H_GAP - k.w
      const kcy = y + h / 2
      pos.set(k.id, { x: kx, y: kcy - k.h / 2 })
      place(k, kx, kcy, dir, children.get(k.id) ?? [])
      y += h + V_GAP
    }
  }
  const kids = children.get(root.id) ?? []
  const cy = root.y + root.h / 2
  place(root, root.x, cy, 1, kids.filter((k) => k.side !== 'left'))
  place(root, root.x, cy, -1, kids.filter((k) => k.side === 'left'))
  getState().mutate(
    (d) => {
      for (const [nid, p] of pos) {
        const el = d.elements[nid]
        if (el) {
          el.x = p.x
          el.y = p.y
        }
      }
    },
    { history: false },
  )
}

/* ---------------- widget actions ---------------- */

export function runWidgetAction(id: string, action: string) {
  const st = getState()
  const el = st.elements[id]
  if (!el) return
  const [name, a, b] = action.split(':')
  switch (name) {
    case 'todo-toggle':
      st.updateElement(id, (e) => {
        if (e.type !== 'todo') return
        const it = e.items.find((i) => i.id === a)
        if (it) it.done = !it.done
      })
      break
    case 'todo-add': {
      const nid = uid()
      st.updateElement(id, (e) => {
        if (e.type === 'todo') e.items.push({ id: nid, text: '', done: false })
      })
      st.setEditing({ id, field: { kind: 'item', itemId: nid } })
      break
    }
    case 'habit-toggle':
      st.updateElement(id, (e) => {
        if (e.type !== 'habit') return
        const k = `${a}:${b}`
        if (e.cells[k]) delete e.cells[k]
        else e.cells[k] = true
      })
      break
    case 'habit-add':
      st.updateElement(id, (e) => {
        if (e.type === 'habit') e.habits.push('New habit')
      })
      st.setEditing({ id, field: { kind: 'habit', index: (el as HabitEl).habits.length } })
      break
    case 'habit-week':
      st.updateElement(id, (e) => {
        if (e.type === 'habit') e.days = Math.min(e.days + 7, 92)
      })
      break
    case 'habit-today':
      st.updateElement(id, (e) => {
        if (e.type !== 'habit') return
        const t = todayISO()
        const [y, m, d] = t.split('-').map(Number)
        const today = new Date(y, m - 1, d)
        const newStart = new Date(today)
        newStart.setDate(today.getDate() - (e.days - 1))
        const [sy, sm, sd] = e.startDate.split('-').map(Number)
        const shift = Math.round((newStart.getTime() - new Date(sy, sm - 1, sd).getTime()) / 86400000)
        const cells: Record<string, boolean> = {}
        for (const [k, v] of Object.entries(e.cells)) {
          const [hi, di] = k.split(':').map(Number)
          const nd = di - shift
          if (v && nd >= 0 && nd < e.days) cells[`${hi}:${nd}`] = true
        }
        e.cells = cells
        e.startDate = `${newStart.getFullYear()}-${String(newStart.getMonth() + 1).padStart(2, '0')}-${String(newStart.getDate()).padStart(2, '0')}`
      })
      break
    case 'col-key':
      st.updateElement(id, (e) => {
        if (e.type !== 'table') return
        const c = e.columns.find((c) => c.id === a)
        if (!c) return
        if (!c.pk && !c.fk) c.pk = true
        else if (c.pk) {
          c.pk = false
          c.fk = true
        } else c.fk = false
      })
      break
    case 'col-add': {
      const cid = uid()
      st.updateElement(id, (e) => {
        if (e.type === 'table') e.columns.push({ id: cid, name: '', dtype: 'text' })
      })
      st.setEditing({ id, field: { kind: 'col', colId: cid, part: 'name' } })
      break
    }
    case 'mind-add':
      addMindChild(id)
      break
    case 'logic-toggle':
      st.updateElement(id, (e) => {
        if (e.type === 'logic' && e.gate === 'IN') e.value = !e.value
      })
      break
  }
}

/** Re-run layout for all auto-sized elements (e.g. after fonts load). */
export function relayoutAll() {
  getState().mutate(
    (d) => {
      for (const id of d.order) layoutWidget(d.elements[id])
    },
    { history: false },
  )
}

export { expandGroups }
