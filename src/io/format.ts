import { z } from 'zod'
import type { BoardSettings, El, Scene } from '../model/types'
import { defaultStyle, layoutWidget, todayISO, uid } from '../model/factory'

export const FORMAT_TYPE = 'vibeboard'
export const FORMAT_VERSION = 1

export interface VibeDoc {
  type: typeof FORMAT_TYPE
  version: number
  name: string
  exportedAt: string
  settings?: BoardSettings
  /** back-to-front */
  elements: El[]
}

export function toDoc(name: string, scene: Scene, settings?: BoardSettings, ids?: string[]): VibeDoc {
  const keep = ids ? new Set(ids) : null
  return {
    type: FORMAT_TYPE,
    version: FORMAT_VERSION,
    name,
    exportedAt: new Date().toISOString(),
    settings,
    elements: scene.order.filter((id) => !keep || keep.has(id)).map((id) => scene.elements[id]),
  }
}

/* ---------------- validation / normalisation ---------------- */

const num = z.number().refine(Number.isFinite)
const pt = z.object({ x: num, y: num })
const styleSchema = z
  .object({
    stroke: z.string(),
    fill: z.string(),
    strokeWidth: num,
    strokeStyle: z.enum(['solid', 'dashed', 'dotted']),
    sketch: z.boolean(),
    opacity: num,
    fontSize: num,
    font: z.enum(['hand', 'sans', 'mono']),
    textAlign: z.enum(['left', 'center', 'right']),
  })
  .partial()

const baseSchema = z.object({
  id: z.string().min(1).optional(),
  x: num.optional(),
  y: num.optional(),
  w: num.optional(),
  h: num.optional(),
  rotation: num.optional(),
  locked: z.boolean().optional(),
  groupIds: z.array(z.string()).optional(),
  style: styleSchema.optional(),
})

const heads = z.enum(['none', 'arrow', 'triangle', 'dot', 'bar', 'diamond', 'one', 'many', 'one-only', 'zero-one', 'zero-many', 'one-many'])

const elSchema = z.discriminatedUnion('type', [
  baseSchema.extend({
    type: z.literal('shape'),
    kind: z.enum(['rect', 'rounded', 'ellipse', 'diamond', 'triangle', 'hexagon', 'parallelogram', 'cylinder', 'cloud', 'star']).catch('rect'),
    text: z.string().catch(''),
  }),
  baseSchema.extend({ type: z.literal('text'), text: z.string().catch('') }),
  baseSchema.extend({ type: z.literal('sticky'), text: z.string().catch('') }),
  baseSchema.extend({ type: z.literal('freedraw'), points: z.array(z.tuple([num, num, num])), highlighter: z.boolean().optional() }),
  baseSchema.extend({
    type: z.literal('connector'),
    points: z.array(pt).min(2),
    start: z.object({ id: z.string() }).optional(),
    end: z.object({ id: z.string() }).optional(),
    routing: z.enum(['straight', 'elbow', 'curve']).catch('straight'),
    startHead: heads.catch('none'),
    endHead: heads.catch('arrow'),
    text: z.string().catch(''),
  }),
  baseSchema.extend({ type: z.literal('image'), src: z.string().refine((s) => /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(s), 'image src must be a data URL') }),
  baseSchema.extend({ type: z.literal('frame'), name: z.string().catch('Frame') }),
  baseSchema.extend({
    type: z.literal('todo'),
    title: z.string().catch('To-do'),
    items: z.array(z.object({ id: z.string().catch(() => uid()), text: z.string().catch(''), done: z.boolean().catch(false) })).catch([]),
  }),
  baseSchema.extend({
    type: z.literal('habit'),
    title: z.string().catch('Habits'),
    habits: z.array(z.string()).catch([]),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).catch(todayISO()),
    days: z.number().int().min(1).max(366).catch(14),
    cells: z.record(z.string(), z.boolean()).catch({}),
  }),
  baseSchema.extend({
    type: z.literal('table'),
    name: z.string().catch('table'),
    columns: z
      .array(z.object({ id: z.string().catch(() => uid()), name: z.string().catch(''), dtype: z.string().catch(''), pk: z.boolean().optional(), fk: z.boolean().optional() }))
      .catch([]),
  }),
  baseSchema.extend({ type: z.literal('mindnode'), text: z.string().catch(''), parentId: z.string().optional(), side: z.enum(['left', 'right']).optional() }),
  baseSchema.extend({
    type: z.literal('logic'),
    gate: z.enum(['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR', 'IN', 'OUT']),
    value: z.boolean().optional(),
    label: z.string().optional(),
  }),
])

/** Validate & fill defaults. Invalid elements are dropped; returns them plus a count of dropped. */
export function normalizeElements(raw: unknown[]): { elements: El[]; dropped: number } {
  const out: El[] = []
  let dropped = 0
  const seen = new Set<string>()
  for (const r of raw) {
    const p = elSchema.safeParse(r)
    if (!p.success) {
      dropped++
      continue
    }
    const v = p.data
    let id = v.id ?? uid()
    if (seen.has(id)) id = uid()
    seen.add(id)
    const el = {
      ...v,
      id,
      x: v.x ?? 0,
      y: v.y ?? 0,
      w: v.w ?? 100,
      h: v.h ?? 100,
      rotation: v.rotation ?? 0,
      groupIds: v.groupIds ?? [],
      style: { ...defaultStyle(), ...(v.style ?? {}) },
    } as El
    out.push(layoutWidget(el))
  }
  return { elements: out, dropped }
}

const docSchema = z.object({
  type: z.literal(FORMAT_TYPE),
  version: z.number(),
  name: z.string().catch('Imported board'),
  settings: z
    .object({ grid: z.enum(['dots', 'lines', 'none']).catch('dots'), snap: z.boolean().catch(false) })
    .optional()
    .catch(undefined),
  elements: z.array(z.unknown()),
})

export function parseDoc(data: unknown): { name: string; settings?: BoardSettings; elements: El[]; dropped: number } {
  const d = docSchema.parse(data)
  if (d.version > FORMAT_VERSION) throw new Error(`This file was made by a newer version (v${d.version}).`)
  const { elements, dropped } = normalizeElements(d.elements)
  return { name: d.name, settings: d.settings, elements, dropped }
}

export function isVibeDoc(data: unknown): boolean {
  return !!data && typeof data === 'object' && (data as { type?: unknown }).type === FORMAT_TYPE
}

/* ---------------- XML (lossless mapping of the same document) ---------------- */

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function encode(tag: string, v: unknown, indent: string): string {
  const open = NAME_RE.test(tag) && tag !== 'm' ? `<${tag}` : `<m k="${esc(tag)}"`
  const close = NAME_RE.test(tag) && tag !== 'm' ? `</${tag}>` : '</m>'
  if (v === null || v === undefined) return `${indent}${open} t="null"/>`
  if (typeof v === 'number') return `${indent}${open} t="n">${v}${close}`
  if (typeof v === 'boolean') return `${indent}${open} t="b">${v}${close}`
  if (typeof v === 'string') return `${indent}${open}>${esc(v)}${close}`
  if (Array.isArray(v)) {
    if (!v.length) return `${indent}${open} t="a"/>`
    return `${indent}${open} t="a">\n${v.map((x) => encode('i', x, indent + '  ')).join('\n')}\n${indent}${close}`
  }
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined)
  if (!entries.length) return `${indent}${open} t="o"/>`
  return `${indent}${open} t="o">\n${entries.map(([k, x]) => encode(k, x, indent + '  ')).join('\n')}\n${indent}${close}`
}

export function docToXml(doc: VibeDoc): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- vibeboard document. Typed values: t="n" number, t="b" boolean, t="a" array of <i>, t="o" object, otherwise string. -->\n${encode('vibeboard', doc, '')}\n`
}

function decode(node: Element): unknown {
  const t = node.getAttribute('t')
  const kids = [...node.children]
  switch (t) {
    case 'null':
      return null
    case 'n':
      return Number(node.textContent)
    case 'b':
      return node.textContent === 'true'
    case 'a':
      return kids.map(decode)
    case 'o': {
      const o: Record<string, unknown> = {}
      for (const k of kids) o[k.tagName === 'm' ? (k.getAttribute('k') ?? '') : k.tagName] = decode(k)
      return o
    }
    default:
      return node.textContent ?? ''
  }
}

export function xmlToDoc(xml: string): unknown {
  const dom = new DOMParser().parseFromString(xml, 'application/xml')
  const err = dom.querySelector('parsererror')
  if (err) throw new Error('Invalid XML: ' + (err.textContent ?? '').slice(0, 120))
  const root = dom.documentElement
  if (root.tagName !== 'vibeboard') throw new Error('Not a vibeboard XML file')
  return decode(root)
}
