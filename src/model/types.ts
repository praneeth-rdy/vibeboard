export type Pt = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

export type StrokeStyle = 'solid' | 'dashed' | 'dotted'
export type FontKind = 'hand' | 'sans' | 'mono'
export type TextAlign = 'left' | 'center' | 'right'

export interface Style {
  stroke: string
  fill: string // 'transparent' allowed
  strokeWidth: number
  strokeStyle: StrokeStyle
  sketch: boolean
  opacity: number // 0..1
  fontSize: number
  font: FontKind
  textAlign: TextAlign
}

interface Base {
  id: string
  x: number
  y: number
  w: number
  h: number
  rotation: number // radians
  locked?: boolean
  groupIds: string[]
  style: Style
}

export type ShapeKind =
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

export interface ShapeEl extends Base {
  type: 'shape'
  kind: ShapeKind
  text: string
}

export interface TextEl extends Base {
  type: 'text'
  text: string
}

export interface StickyEl extends Base {
  type: 'sticky'
  text: string
}

export interface FreedrawEl extends Base {
  type: 'freedraw'
  /** points relative to (x, y): [x, y, pressure] */
  points: [number, number, number][]
  highlighter?: boolean
}

export type Arrowhead =
  | 'none'
  | 'arrow'
  | 'triangle'
  | 'dot'
  | 'bar'
  | 'diamond'
  | 'one'
  | 'many'
  | 'one-only'
  | 'zero-one'
  | 'zero-many'
  | 'one-many'

export type Routing = 'straight' | 'elbow' | 'curve'

export interface Binding {
  id: string
}

export interface ConnectorEl extends Base {
  type: 'connector'
  /** Absolute world points. First/last are overridden when bound. */
  points: Pt[]
  start?: Binding
  end?: Binding
  routing: Routing
  startHead: Arrowhead
  endHead: Arrowhead
  text: string
}

export interface ImageEl extends Base {
  type: 'image'
  src: string // data URL
}

export interface FrameEl extends Base {
  type: 'frame'
  name: string
}

export interface TodoItem {
  id: string
  text: string
  done: boolean
}
export interface TodoEl extends Base {
  type: 'todo'
  title: string
  items: TodoItem[]
}

export interface HabitEl extends Base {
  type: 'habit'
  title: string
  habits: string[]
  /** ISO date (YYYY-MM-DD) of the first column */
  startDate: string
  days: number
  /** key: `${habitIndex}:${dayIndex}` */
  cells: Record<string, boolean>
}

export interface Column {
  id: string
  name: string
  dtype: string
  pk?: boolean
  fk?: boolean
}
export interface TableEl extends Base {
  type: 'table'
  name: string
  columns: Column[]
}

export interface MindNodeEl extends Base {
  type: 'mindnode'
  text: string
  parentId?: string
  side?: 'left' | 'right'
}

export type Gate = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR' | 'XNOR' | 'IN' | 'OUT'
export interface LogicEl extends Base {
  type: 'logic'
  gate: Gate
  /** only for IN */
  value?: boolean
  label?: string
}

export type El =
  | ShapeEl
  | TextEl
  | StickyEl
  | FreedrawEl
  | ConnectorEl
  | ImageEl
  | FrameEl
  | TodoEl
  | HabitEl
  | TableEl
  | MindNodeEl
  | LogicEl

export type ElType = El['type']

export interface Viewport {
  x: number // screen offset
  y: number
  zoom: number
}

export interface BoardSettings {
  grid: 'dots' | 'lines' | 'none'
  snap: boolean
}

export interface Scene {
  elements: Record<string, El>
  order: string[] // back -> front
}

export interface BoardMeta {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  thumbnail?: string
  /** Plain-language description of what is on the board, used as the preview's alt text. */
  summary?: string
}

export interface BoardDoc extends Scene {
  id: string
  viewport: Viewport
  settings: BoardSettings
  /** Last content edit (elements, order, settings), ms since epoch. Viewport moves don't change it. Set by persistence/db. */
  updatedAt?: number
}

/** A deleted board, kept so the delete can sync. Local only until a signed-in sync pushes it. */
export interface BoardTombstone {
  id: string
  deletedAt: number
}

/** Editable sub-fields used by the inline text editor */
export type EditField =
  | { kind: 'text' }
  | { kind: 'title' }
  | { kind: 'item'; itemId: string }
  | { kind: 'habit'; index: number }
  | { kind: 'col'; colId: string; part: 'name' | 'dtype' }
