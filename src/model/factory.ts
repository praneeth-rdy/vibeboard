import { nanoid } from 'nanoid'
import type {
  ConnectorEl,
  El,
  FrameEl,
  Gate,
  HabitEl,
  ImageEl,
  LogicEl,
  MindNodeEl,
  Pt,
  ShapeEl,
  ShapeKind,
  StickyEl,
  Style,
  TableEl,
  TextEl,
  TodoEl,
} from './types'
import { lineHeight, measure, textBlockSize, wrap } from './text'

export const uid = () => nanoid(10)

export const INK = '#1e1e24'

export const STROKE_COLORS = ['#1e1e24', '#2E4A9E', '#4F6D8A', '#3B7A6E', '#8A6D1F', '#A2453B', '#5C4B8A', '#7A7D85']
export const FILL_COLORS = ['transparent', '#ffffff', '#ECE9F3', '#F2EBE3', '#E9EDF7', '#E4EFEC', '#F5EFDC', '#F4E4E1', '#ECECEA']
export const STICKY_COLORS = ['#F7E9A8', '#ECEAE4', '#DDE8F5', '#DCEBDF', '#F3E0CF', '#E6E1F0']

export const defaultStyle = (): Style => ({
  stroke: INK,
  fill: 'transparent',
  strokeWidth: 2,
  strokeStyle: 'solid',
  sketch: true,
  opacity: 1,
  fontSize: 20,
  font: 'hand',
  textAlign: 'center',
})

const base = (x: number, y: number, w: number, h: number, style: Style) => ({
  id: uid(),
  x,
  y,
  w,
  h,
  rotation: 0,
  groupIds: [] as string[],
  style: { ...style },
})

export function createShape(kind: ShapeKind, x: number, y: number, w: number, h: number, style: Style, text = ''): ShapeEl {
  return { ...base(x, y, w, h, style), type: 'shape', kind, text }
}

export function createText(x: number, y: number, text: string, style: Style): TextEl {
  const s = { ...style, textAlign: 'left' as const }
  const { w, h } = textBlockSize(text || ' ', s.font, s.fontSize)
  return { ...base(x, y, w, h, s), type: 'text', text }
}

export function createSticky(x: number, y: number, color: string, style: Style): StickyEl {
  return {
    ...base(x, y, 200, 200, { ...style, fill: color, stroke: 'transparent', fontSize: 22, textAlign: 'left', sketch: false }),
    type: 'sticky',
    text: '',
  }
}

export function createConnector(a: Pt, b: Pt, style: Style, arrow = true): ConnectorEl {
  return {
    ...base(0, 0, 0, 0, style),
    type: 'connector',
    points: [a, b],
    routing: 'straight',
    startHead: 'none',
    endHead: arrow ? 'arrow' : 'none',
    text: '',
  }
}

export function createImage(x: number, y: number, w: number, h: number, src: string): ImageEl {
  return { ...base(x, y, w, h, defaultStyle()), type: 'image', src }
}

export function createFrame(x: number, y: number, w: number, h: number, name = 'Frame'): FrameEl {
  return {
    ...base(x, y, w, h, { ...defaultStyle(), stroke: '#7A7D85', fill: 'transparent', strokeWidth: 1, sketch: false, font: 'sans', fontSize: 14 }),
    type: 'frame',
    name,
  }
}

const widgetStyle = (style: Style): Style => ({ ...style, sketch: false, font: 'sans', fontSize: 15, textAlign: 'left', strokeWidth: 1.5 })

export function createTodo(x: number, y: number, style: Style): TodoEl {
  const el: TodoEl = {
    ...base(x, y, 280, 0, { ...widgetStyle(style), fill: '#ffffff' }),
    type: 'todo',
    title: 'To-do',
    items: [
      { id: uid(), text: 'First thing', done: false },
      { id: uid(), text: 'Second thing', done: false },
    ],
  }
  return layoutWidget(el) as TodoEl
}

export const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function createHabit(x: number, y: number, style: Style): HabitEl {
  const d = new Date()
  d.setDate(d.getDate() - 6)
  const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const el: HabitEl = {
    ...base(x, y, 0, 0, { ...widgetStyle(style), fill: '#ffffff' }),
    type: 'habit',
    title: 'Habit tracker',
    habits: ['Drink water', 'Read 20 min', 'Move'],
    startDate: start,
    days: 14,
    cells: {},
  }
  return layoutWidget(el) as HabitEl
}

export function createTable(x: number, y: number, style: Style, name = 'users'): TableEl {
  const el: TableEl = {
    ...base(x, y, 240, 0, { ...widgetStyle(style), fill: '#ffffff', font: 'mono', fontSize: 13 }),
    type: 'table',
    name,
    columns: [
      { id: uid(), name: 'id', dtype: 'uuid', pk: true },
      { id: uid(), name: 'created_at', dtype: 'timestamp' },
    ],
  }
  return layoutWidget(el) as TableEl
}

export const MIND_COLORS = ['#2E4A9E', '#3B7A6E', '#8A6D1F', '#4F6D8A', '#A2453B', '#5C4B8A']

export function createMindNode(x: number, y: number, text: string, style: Style, parentId?: string): MindNodeEl {
  const el: MindNodeEl = {
    ...base(x, y, 0, 0, { ...style, sketch: false, font: 'sans', fontSize: parentId ? 16 : 20, textAlign: 'center', fill: parentId ? '#ffffff' : '#262A33', stroke: parentId ? '#2E4A9E' : '#262A33' }),
    type: 'mindnode',
    text,
    parentId,
  }
  return layoutWidget(el) as MindNodeEl
}

const IN_LABELS = 'ABCDEFGHIJKLMNOP'.split('')
const OUT_LABELS = 'YZQRSTUVWX'.split('')

/** Next unused input/output label (A, B, C… for inputs; Y, Z, Q… for outputs). */
export function nextLogicLabel(gate: Gate, existing: Iterable<{ type: string; gate?: Gate; label?: string }>) {
  const pool = gate === 'IN' ? IN_LABELS : gate === 'OUT' ? OUT_LABELS : null
  if (!pool) return undefined
  const used = new Set<string>()
  for (const e of existing) if (e.type === 'logic' && e.gate === gate && e.label) used.add(e.label)
  for (const l of pool) if (!used.has(l)) return l
  for (let i = 2; ; i++) if (!used.has(pool[0] + i)) return pool[0] + i
}

export function createLogic(x: number, y: number, gate: Gate, style: Style, label?: string): LogicEl {
  const io = gate === 'IN' || gate === 'OUT'
  return {
    ...base(x, y, io ? 48 : 80, io ? 48 : 56, { ...style, sketch: false, fill: '#ffffff', font: 'mono', fontSize: 13 }),
    type: 'logic',
    gate,
    value: gate === 'IN' ? false : undefined,
    label: label ?? (gate === 'IN' ? 'A' : gate === 'OUT' ? 'Y' : undefined),
  }
}

/* ---------- widget layout constants (shared by renderers & editors) ---------- */

export const TODO = { header: 46, row: 32, pad: 12 }
export const HABIT = { header: 46, dayRow: 40, row: 32, label: 150, day: 30, streak: 64, pad: 12 }
export const TABLE = { header: 38, row: 28 }

/** Recompute derived sizes for auto-sized elements. */
export function layoutWidget(el: El): El {
  switch (el.type) {
    case 'todo':
      el.h = TODO.header + el.items.length * TODO.row + TODO.pad
      el.w = Math.max(el.w, 200)
      return el
    case 'habit':
      el.w = HABIT.label + el.days * HABIT.day + HABIT.streak + HABIT.pad * 2
      el.h = HABIT.header + HABIT.dayRow + el.habits.length * HABIT.row + HABIT.pad
      return el
    case 'table':
      el.h = TABLE.header + el.columns.length * TABLE.row + 6
      el.w = Math.max(el.w, 160)
      return el
    case 'mindnode': {
      const { font, fontSize } = el.style
      const lines = wrap(el.text || ' ', font, fontSize, 260, el.parentId ? 500 : 700)
      const tw = Math.max(...lines.map((l) => measure(l, font, fontSize, el.parentId ? 500 : 700)))
      el.w = Math.max(72, Math.ceil(tw) + 32)
      el.h = Math.ceil(lines.length * lineHeight(font, fontSize)) + 20
      return el
    }
    case 'text': {
      const { w, h } = textBlockSize(el.text || ' ', el.style.font, el.style.fontSize)
      el.w = w
      el.h = h
      return el
    }
    default:
      return el
  }
}

export const isAutoSized = (el: El) => el.type === 'habit' || el.type === 'mindnode'
export const isAutoHeight = (el: El) => el.type === 'todo' || el.type === 'table' || el.type === 'habit' || el.type === 'mindnode'
