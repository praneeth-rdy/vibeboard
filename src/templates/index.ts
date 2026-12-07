import type { Arrowhead, Column, ConnectorEl, El, MindNodeEl, Routing, Style, TextEl } from '../model/types'
import {
  createConnector,
  createFrame,
  createHabit,
  createLogic,
  createMindNode,
  createShape,
  createSticky,
  createTable,
  createText,
  createTodo,
  defaultStyle,
  layoutWidget,
  MIND_COLORS,
  STICKY_COLORS,
  uid,
} from '../model/factory'

export interface Template {
  id: string
  name: string
  description: string
  emoji: string
  build(): El[]
}

/* ---------------------------------- helpers ---------------------------------- */

type Boxed = { id: string; x: number; y: number; w: number; h: number }

const center = (el: Boxed) => ({ x: el.x + el.w / 2, y: el.y + el.h / 2 })

const YELLOW = STICKY_COLORS[0]
const PINK = STICKY_COLORS[1]
const BLUE = STICKY_COLORS[2]
const LIME = STICKY_COLORS[3]
const PEACH = STICKY_COLORS[4]
const LILAC = STICKY_COLORS[5]

interface LinkOpts {
  routing?: Routing
  startHead?: Arrowhead
  endHead?: Arrowhead
  text?: string
}

/** Connector bound from `a` to `b`. */
function link(a: Boxed, b: Boxed, style: Style, opts: LinkOpts = {}): ConnectorEl {
  const c = createConnector(center(a), center(b), style, true)
  c.start = { id: a.id }
  c.end = { id: b.id }
  if (opts.routing) c.routing = opts.routing
  if (opts.startHead) c.startHead = opts.startHead
  if (opts.endHead) c.endHead = opts.endHead
  if (opts.text !== undefined) c.text = opts.text
  return c
}

function heading(text: string, x: number, y: number, fontSize = 36, overrides: Partial<Style> = {}): TextEl {
  const el = createText(x, y, text, { ...defaultStyle(), font: 'sans', fontSize, sketch: false, ...overrides })
  el.text = text
  layoutWidget(el)
  return el
}

/** Heading horizontally centred on `cx`, with its bottom edge at `bottom`. */
function centredHeading(text: string, cx: number, bottom: number, fontSize = 36, overrides: Partial<Style> = {}): TextEl {
  const el = heading(text, 0, 0, fontSize, overrides)
  el.x = Math.round(cx - el.w / 2)
  el.y = Math.round(bottom - el.h)
  return el
}

function sticky(x: number, y: number, w: number, h: number, color: string, text: string, fontSize = 20) {
  const s = createSticky(x, y, color, defaultStyle())
  s.w = w
  s.h = h
  s.text = text
  s.style.fontSize = fontSize
  return s
}

function todo(x: number, y: number, w: number, title: string, items: [string, boolean][]) {
  const t = createTodo(x, y, defaultStyle())
  t.w = w
  t.title = title
  t.items = items.map(([text, done]) => ({ id: uid(), text, done }))
  layoutWidget(t)
  return t
}

/* --------------------------------- flowchart --------------------------------- */

function buildFlowchart(): El[] {
  const st = defaultStyle()
  const s = (fill: string): Style => ({ ...st, fill })
  const at = (w: number, y: number) => ({ x: -w / 2, y })

  const p = at(160, 0)
  const start = createShape('ellipse', p.x, p.y, 160, 64, s('#D3F9D8'), 'Start')
  const q = at(240, 120)
  const input = createShape('parallelogram', q.x, q.y, 240, 80, s('#DBEAFE'), 'Read order form')
  const r = at(220, 256)
  const validate = createShape('rounded', r.x, r.y, 220, 80, s('#EDE7FF'), 'Validate fields')
  const d = at(200, 392)
  const decision = createShape('diamond', d.x, d.y, 200, 120, s('#FFF3BF'), 'Valid?')
  const c = at(180, 568)
  const db = createShape('cylinder', c.x, c.y, 180, 100, s('#FFE3F7'), 'Save to DB')
  const e = at(160, 724)
  const end = createShape('ellipse', e.x, e.y, 160, 64, s('#D3F9D8'), 'End')
  // "No" branch sits to the right of the decision, vertically centred on it.
  const error = createShape('rounded', 220, 452 - 40, 200, 80, s('#FFE3E3'), 'Show error')

  const title = centredHeading('Checkout flow', 0, -32, 36, { stroke: '#1e1e24' })

  return [
    title,
    start,
    input,
    validate,
    decision,
    db,
    end,
    error,
    link(start, input, st),
    link(input, validate, st),
    link(validate, decision, st),
    link(decision, db, st, { text: 'Yes' }),
    link(decision, error, st, { text: 'No' }),
    link(error, input, st, { routing: 'elbow', text: 'retry' }),
    link(db, end, st),
  ]
}

/* ------------------------------------ ER ------------------------------------- */

type ColSpec = [name: string, dtype: string, key?: 'pk' | 'fk']

function table(x: number, y: number, name: string, cols: ColSpec[]) {
  const t = createTable(x, y, defaultStyle(), name)
  t.w = 260
  t.columns = cols.map(([n, dtype, key]): Column => {
    const col: Column = { id: uid(), name: n, dtype }
    if (key === 'pk') col.pk = true
    if (key === 'fk') col.fk = true
    return col
  })
  layoutWidget(t)
  return t
}

function buildER(): El[] {
  const st: Style = { ...defaultStyle(), sketch: false, strokeWidth: 1.5, font: 'sans', fontSize: 14 }
  const gap = 120
  const col = (i: number) => i * (260 + gap)

  const users = table(col(0), 0, 'users', [
    ['id', 'uuid', 'pk'],
    ['email', 'varchar(255)'],
    ['full_name', 'text'],
    ['created_at', 'timestamptz'],
  ])
  const orders = table(col(1), 0, 'orders', [
    ['id', 'uuid', 'pk'],
    ['user_id', 'uuid', 'fk'],
    ['status', 'text'],
    ['total_cents', 'integer'],
    ['placed_at', 'timestamptz'],
  ])
  const items = table(col(2), 0, 'order_items', [
    ['id', 'uuid', 'pk'],
    ['order_id', 'uuid', 'fk'],
    ['product_id', 'uuid', 'fk'],
    ['quantity', 'integer'],
    ['unit_cents', 'integer'],
  ])
  const products = table(col(3), 0, 'products', [
    ['id', 'uuid', 'pk'],
    ['sku', 'varchar(64)'],
    ['name', 'text'],
    ['price_cents', 'integer'],
    ['stock', 'integer'],
  ])

  const title = heading('Shop database', 0, -80, 32)

  return [
    title,
    users,
    orders,
    items,
    products,
    link(users, orders, st, { routing: 'elbow', startHead: 'one-only', endHead: 'zero-many' }),
    link(orders, items, st, { routing: 'elbow', startHead: 'one-only', endHead: 'one-many' }),
    link(products, items, st, { routing: 'elbow', startHead: 'one-only', endHead: 'zero-many' }),
  ]
}

/* ---------------------------------- mind map --------------------------------- */

interface MindSpec {
  text: string
  children?: MindSpec[]
}

const MIND_H_GAP = 64
const LEAF_GAP = 14
const BRANCH_GAP = 28

interface MindTree {
  node: MindNodeEl
  kids: MindTree[]
}

function buildMindmap(): El[] {
  const st = defaultStyle()
  const root = createMindNode(0, 0, 'Product launch 🚀', st)

  const right: MindSpec[] = [
    { text: 'Marketing 📣', children: [{ text: 'Landing page' }, { text: 'Launch email' }, { text: 'Social teasers' }] },
    { text: 'Engineering 🛠️', children: [{ text: 'Feature freeze' }, { text: 'Load testing' }, { text: 'Rollback plan' }] },
    { text: 'Timeline 📅', children: [{ text: 'Beta — Mar 3' }, { text: 'GA — Mar 24' }] },
  ]
  const left: MindSpec[] = [
    { text: 'Sales 💼', children: [{ text: 'Pricing tiers' }, { text: 'Demo script' }, { text: 'Partner outreach' }] },
    { text: 'Support 🎧', children: [{ text: 'FAQ & docs' }, { text: 'On-call rota' }] },
  ]

  const out: El[] = [root]
  let colorIndex = 0

  const make = (spec: MindSpec, parent: MindNodeEl, color: string, side?: 'left' | 'right'): MindTree => {
    const node = createMindNode(0, 0, spec.text, st, parent.id)
    node.style.stroke = color
    node.style.fill = '#ffffff'
    if (side) node.side = side
    layoutWidget(node)
    out.push(node)
    return { node, kids: (spec.children ?? []).map((c) => make(c, node, color)) }
  }

  const height = (t: MindTree): number => {
    if (!t.kids.length) return t.node.h
    const kids = t.kids.reduce((s, k) => s + height(k), 0) + LEAF_GAP * (t.kids.length - 1)
    return Math.max(t.node.h, kids)
  }

  const place = (t: MindTree, anchorX: number, cy: number, side: 'left' | 'right') => {
    const n = t.node
    n.x = Math.round(side === 'right' ? anchorX : anchorX - n.w)
    n.y = Math.round(cy - n.h / 2)
    const total = t.kids.reduce((s, k) => s + height(k), 0) + LEAF_GAP * Math.max(0, t.kids.length - 1)
    let y = cy - total / 2
    const nextX = side === 'right' ? n.x + n.w + MIND_H_GAP : n.x - MIND_H_GAP
    for (const k of t.kids) {
      const h = height(k)
      place(k, nextX, y + h / 2, side)
      y += h + LEAF_GAP
    }
  }

  root.x = Math.round(-root.w / 2)
  root.y = Math.round(-root.h / 2)

  for (const [specs, side] of [
    [right, 'right'],
    [left, 'left'],
  ] as const) {
    const trees = specs.map((s) => make(s, root, MIND_COLORS[colorIndex++ % MIND_COLORS.length], side))
    const total = trees.reduce((s, t) => s + height(t), 0) + BRANCH_GAP * (trees.length - 1)
    let y = -total / 2
    const anchorX = side === 'right' ? root.x + root.w + MIND_H_GAP : root.x - MIND_H_GAP
    for (const t of trees) {
      const h = height(t)
      place(t, anchorX, y + h / 2, side)
      y += h + BRANCH_GAP
    }
  }

  return out
}

/* ----------------------------------- kanban ---------------------------------- */

function buildKanban(): El[] {
  const colW = 260
  const gap = 40
  const pad = 20
  const sw = colW - pad * 2
  const sh = 120
  const columns: { name: string; tasks: [string, string][] }[] = [
    {
      name: 'To do',
      tasks: [
        ['Write onboarding copy', YELLOW],
        ['Design empty states', PINK],
        ['Add CSV export', BLUE],
      ],
    },
    {
      name: 'Doing',
      tasks: [
        ['Dark mode polish', LILAC],
        ['Fix login redirect bug', PEACH],
      ],
    },
    {
      name: 'Review',
      tasks: [
        ['Search API pagination', BLUE],
        ['Update pricing page', YELLOW],
      ],
    },
    {
      name: 'Done ✅',
      tasks: [
        ['Set up CI pipeline', LIME],
        ['Ship v1.2 release notes', LIME],
        ['Migrate to Postgres 16', LIME],
      ],
    },
  ]
  const frameH = pad + 3 * (sh + pad)
  const out: El[] = [heading('Sprint board', 0, -96, 36)]
  columns.forEach((c, i) => {
    const x = i * (colW + gap)
    out.push(createFrame(x, 0, colW, frameH, c.name))
    c.tasks.forEach(([text, color], j) => {
      out.push(sticky(x + pad, pad + j * (sh + pad), sw, sh, color, text))
    })
  })
  return out
}

/* ----------------------------------- retro ----------------------------------- */

function buildRetro(): El[] {
  const colW = 300
  const gap = 40
  const pad = 20
  const sw = colW - pad * 2
  const sh = 110
  const frameH = pad + 3 * (sh + pad)
  const out: El[] = [heading('Sprint 24 retro', 0, -96, 36)]

  const went: [string, string][] = [
    ['Shipped search on time 🎉', LIME],
    ['Pairing on the tricky migration', LIME],
    ['Fast PR reviews this sprint', YELLOW],
  ]
  const improve: [string, string][] = [
    ['Flaky e2e tests slowed merges', PINK],
    ['Scope crept mid-sprint', PEACH],
    ['Too many meetings on Tuesday', PINK],
  ]

  const x0 = 0
  const x1 = colW + gap
  const x2 = 2 * (colW + gap)
  out.push(createFrame(x0, 0, colW, frameH, 'Went well 😀'))
  went.forEach(([t, c], j) => out.push(sticky(x0 + pad, pad + j * (sh + pad), sw, sh, c, t)))
  out.push(createFrame(x1, 0, colW, frameH, 'To improve 🤔'))
  improve.forEach(([t, c], j) => out.push(sticky(x1 + pad, pad + j * (sh + pad), sw, sh, c, t)))

  out.push(createFrame(x2, 0, colW, frameH, 'Action items 🎯'))
  const actions = todo(x2 + pad, pad, sw, 'Action items', [
    ['Quarantine flaky tests — Priya', false],
    ['Freeze scope after planning — Sam', false],
    ['Make Tuesday no-meeting day — Lee', false],
    ['Share retro notes in #team', true],
  ])
  out.push(actions)
  out.push(sticky(x2 + pad, actions.y + actions.h + pad, sw, sh, BLUE, 'Revisit these at next retro 🔁'))
  return out
}

/* ------------------------------------ SWOT ----------------------------------- */

function buildSwot(): El[] {
  const qw = 460
  const qh = 360
  const gap = 24
  const pad = 24
  const sw = (qw - pad * 3) / 2
  const sh = 120
  const quads: { title: string; fill: string; stroke: string; sticky: string; notes: string[] }[] = [
    { title: '💪 Strengths', fill: '#D3F9D8', stroke: '#12B886', sticky: LIME, notes: ['Loyal early adopters', 'Fast release cadence', 'Works fully offline'] },
    { title: '⚠️ Weaknesses', fill: '#FFE3E3', stroke: '#FA5252', sticky: PINK, notes: ['Small sales team', 'No mobile app yet', 'Thin documentation'] },
    { title: '🌱 Opportunities', fill: '#DBEAFE', stroke: '#2F80ED', sticky: BLUE, notes: ['Education market', 'Integrations marketplace', 'Remote-first teams'] },
    { title: '🌩️ Threats', fill: '#FFF3BF', stroke: '#F59F00', sticky: YELLOW, notes: ['Big incumbents bundling', 'Price-sensitive buyers', 'Privacy regulation'] },
  ]
  const out: El[] = [centredHeading('SWOT analysis', qw + gap / 2, -32, 36)]
  quads.forEach((q, i) => {
    const x = (i % 2) * (qw + gap)
    const y = Math.floor(i / 2) * (qh + gap)
    out.push(
      createShape('rounded', x, y, qw, qh, { ...defaultStyle(), sketch: false, fill: q.fill, stroke: q.stroke, strokeWidth: 2 }),
    )
    out.push(heading(q.title, x + pad, y + 20, 24, { stroke: '#1e1e24' }))
    q.notes.forEach((n, j) => {
      const sx = x + pad + (j % 2) * (sw + pad)
      const sy = y + 80 + Math.floor(j / 2) * (sh + 16)
      out.push(sticky(sx, sy, sw, sh, q.sticky, n))
    })
  })
  return out
}

/* ----------------------------------- habits ---------------------------------- */

function buildHabits(): El[] {
  const habit = createHabit(0, 0, defaultStyle())
  habit.title = 'Daily habits'
  habit.habits = ['💧 Drink water', '📚 Read 20 min', '🏃 Move 30 min', '🧘 Meditate']
  // Pre-fill a plausible streak for the days before today (today is column 6).
  const pattern = ['111101', '101110', '110111', '011011']
  pattern.forEach((row, h) => [...row].forEach((v, d) => v === '1' && (habit.cells[`${h}:${d}`] = true)))
  layoutWidget(habit)

  const today = todo(habit.w + 40, 0, 280, 'Today', [
    ['Plan the week', true],
    ['30 min deep work block', false],
    ['Call mom', false],
    ['Evening walk', false],
  ])
  return [heading('My week 🌱', 0, -80, 36), habit, today]
}

/* ----------------------------------- logic ----------------------------------- */

function buildLogic(): El[] {
  const st: Style = { ...defaultStyle(), sketch: false }
  const wire: Style = { ...st, strokeWidth: 2 }
  const a = createLogic(0, 0, 'IN', st)
  a.label = 'A'
  const b = createLogic(0, 160, 'IN', st)
  b.label = 'B'
  // gates are 80x56; centre them on each input row
  const xor = createLogic(220, 24 - 28, 'XOR', st)
  const and = createLogic(220, 184 - 28, 'AND', st)
  const sum = createLogic(440, 0, 'OUT', st)
  sum.label = 'Sum'
  const carry = createLogic(440, 160, 'OUT', st)
  carry.label = 'Carry'
  const w = (s: Boxed, d: Boxed) => link(s, d, wire, { routing: 'elbow', endHead: 'none' })
  return [
    heading('Half adder', 0, -110, 32),
    heading('Sum = A XOR B · Carry = A AND B', 0, -58, 16, { stroke: '#868E96', font: 'mono' }),
    a,
    b,
    xor,
    and,
    sum,
    carry,
    w(a, xor),
    w(b, xor),
    w(a, and),
    w(b, and),
    w(xor, sum),
    w(and, carry),
  ]
}

/* --------------------------------- brainstorm -------------------------------- */

function buildBrainstorm(): El[] {
  const st = defaultStyle()
  const cloud = createShape('cloud', -170, -110, 340, 220, { ...st, fill: '#EDE7FF', stroke: '#7C5CFF', fontSize: 24 }, 'How might we make\nonboarding delightful?')
  const ideas = [
    'Interactive product tour',
    'Sample data on first run',
    'Progress checklist',
    'Personal welcome video',
    'Templates gallery',
    'Buddy / mentor match',
    'Celebrate first win 🎉',
    'Weekly tips email',
  ]
  const sw = 170
  const sh = 120
  const rx = 440
  const ry = 300
  const out: El[] = [cloud]
  ideas.forEach((text, i) => {
    const t = (i / ideas.length) * Math.PI * 2 - Math.PI / 2
    const cx = Math.round(Math.cos(t) * rx)
    const cy = Math.round(Math.sin(t) * ry)
    const s = sticky(cx - sw / 2, cy - sh / 2, sw, sh, STICKY_COLORS[i % STICKY_COLORS.length], text, 18)
    out.push(s)
    out.push(link(cloud, s, { ...st, stroke: '#868E96' }, { routing: 'curve', endHead: 'none' }))
  })
  return out
}

/* --------------------------------- registry ---------------------------------- */

export const TEMPLATES: Template[] = [
  { id: 'blank', name: 'Blank board', description: 'Start from an empty canvas.', emoji: '⬜', build: () => [] },
  { id: 'flowchart', name: 'Flowchart', description: 'Process flow with a decision, I/O, and a database step.', emoji: '🔀', build: buildFlowchart },
  { id: 'er', name: 'Database schema', description: 'Users, orders, items and products with ER relations.', emoji: '🗄️', build: buildER },
  { id: 'mindmap', name: 'Mind map', description: 'Product launch plan branching left and right.', emoji: '🧠', build: buildMindmap },
  { id: 'kanban', name: 'Kanban', description: 'To do, Doing, Review and Done columns with tasks.', emoji: '📋', build: buildKanban },
  { id: 'retro', name: 'Sprint retro', description: 'What went well, what to improve, and action items.', emoji: '🔁', build: buildRetro },
  { id: 'swot', name: 'SWOT analysis', description: 'Strengths, weaknesses, opportunities and threats.', emoji: '🧭', build: buildSwot },
  { id: 'habits', name: 'Habit tracker', description: 'Two-week habit grid plus a daily to-do list.', emoji: '🌱', build: buildHabits },
  { id: 'logic', name: 'Logic circuit', description: 'Half adder built from XOR and AND gates.', emoji: '⚡', build: buildLogic },
  { id: 'brainstorm', name: 'Brainstorm', description: 'Central question surrounded by idea stickies.', emoji: '💡', build: buildBrainstorm },
]
