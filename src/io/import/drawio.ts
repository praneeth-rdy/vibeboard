import type { Arrowhead, ConnectorEl, El, Pt, ShapeKind, Style, TextAlign } from '../../model/types'
import { INK, createConnector, createFrame, createImage, createShape, createText, defaultStyle, layoutWidget, uid } from '../../model/factory'

type StyleMap = Record<string, string>

function parseStyle(s: string | null): { shape: string; map: StyleMap } {
  const map: StyleMap = {}
  let shape = ''
  if (!s) return { shape, map }
  // image data URLs may contain ';base64,' which would otherwise split the value
  const img = s.match(/(?:^|;)image=(data:[^;,]*(?:;base64)?,[^;]*)/)
  const rest = img ? s.replace(img[0], img[0].startsWith(';') ? ';' : '') : s
  if (img) map.image = img[1]
  for (const tok of rest.split(';')) {
    const t = tok.trim()
    if (!t) continue
    const i = t.indexOf('=')
    if (i < 0) {
      if (!shape) shape = t
      continue
    }
    map[t.slice(0, i)] = t.slice(i + 1)
  }
  if (map.shape) shape = map.shape
  return { shape, map }
}

function decodeEntities(s: string) {
  const ta = typeof document !== 'undefined' ? document.createElement('textarea') : null
  if (ta) {
    ta.innerHTML = s
    return ta.value
  }
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
}

export function htmlToText(v: string): string {
  if (!/[<&]/.test(v)) return v.trim()
  const s = v
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li|h\d|tr)>\s*/gi, '\n')
    .replace(/<(div|p|li|h\d|tr)\b[^>]*>/gi, (_m, _t, off: number) => (off === 0 ? '' : '\n'))
    .replace(/<[^>]+>/g, '')
  return decodeEntities(s)
    .replace(/ /g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

async function inflate(b64: string): Promise<string> {
  const bin = atob(b64.replace(/\s+/g, ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes)
      c.close()
    },
  }).pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
  }
  const dec = new TextDecoder()
  return chunks.map((c) => dec.decode(c, { stream: true })).join('') + dec.decode()
}

const parseXml = (xml: string) => {
  const dom = new DOMParser().parseFromString(xml, 'application/xml')
  if (dom.querySelector('parsererror')) throw new Error("This draw.io file couldn't be read (invalid XML).")
  return dom
}

async function graphModel(xml: string): Promise<Element> {
  const dom = parseXml(xml)
  const root = dom.documentElement
  if (root.tagName === 'mxGraphModel') return root
  if (root.tagName !== 'mxfile') throw new Error('Not a draw.io file')
  const diagram = root.getElementsByTagName('diagram')[0]
  if (!diagram) throw new Error('The draw.io file has no diagram')
  const inline = diagram.getElementsByTagName('mxGraphModel')[0]
  if (inline) return inline
  const text = (diagram.textContent ?? '').trim()
  if (!text) throw new Error('The draw.io diagram is empty')
  let decoded: string
  try {
    decoded = decodeURIComponent(await inflate(text))
  } catch {
    throw new Error("This draw.io file's compressed diagram couldn't be decoded.")
  }
  return parseXml(decoded).documentElement
}

const HEADS: Record<string, Arrowhead> = {
  none: 'none',
  block: 'triangle',
  blockThin: 'triangle',
  classic: 'arrow',
  classicThin: 'arrow',
  open: 'arrow',
  openThin: 'arrow',
  openAsync: 'arrow',
  async: 'arrow',
  oval: 'dot',
  dot: 'dot',
  circle: 'dot',
  circlePlus: 'dot',
  diamond: 'diamond',
  diamondThin: 'diamond',
  dash: 'bar',
  ERmany: 'many',
  ERone: 'one',
  ERmandOne: 'one-only',
  ERzeroToMany: 'zero-many',
  ERoneToMany: 'one-many',
  ERzeroToOne: 'zero-one',
}
const head = (v: string | undefined, d: Arrowhead): Arrowhead => (v === undefined || v === '' ? d : (HEADS[v] ?? 'arrow'))

const color = (v: string | undefined, d: string) => {
  if (!v || v === 'default') return d
  if (v === 'none') return 'transparent'
  const l = v.toLowerCase()
  return l === '#000000' || l === '#000' ? INK : v
}

function shapeKind(shape: string, map: StyleMap): ShapeKind {
  const s = shape.toLowerCase()
  if (s.includes('ellipse') || s.includes('start_') || s === 'mxgraph.flowchart.on-page_reference') return 'ellipse'
  if (s === 'rhombus' || s.includes('decision')) return 'diamond'
  if (s === 'triangle' || s.includes('extract') || s.includes('merge_or_storage')) return 'triangle'
  if (s === 'hexagon' || s.includes('preparation')) return 'hexagon'
  if (s.includes('parallelogram') || s.includes('flowchart.data')) return 'parallelogram'
  if (s.startsWith('cylinder') || s.includes('database')) return 'cylinder'
  if (s === 'cloud') return 'cloud'
  if (s.includes('terminator') || map.rounded === '1') return 'rounded'
  return 'rect'
}

interface Cell {
  id: string
  value: string
  style: string
  vertex: boolean
  edge: boolean
  parent: string
  source?: string
  target?: string
  geo: Element | null
}

export async function fromDrawio(xml: string): Promise<El[]> {
  const model = await graphModel(xml)
  const cells: Cell[] = []
  for (const c of [...model.getElementsByTagName('mxCell')]) {
    const wrap = c.parentElement && c.parentElement.tagName !== 'root' && c.parentElement.hasAttribute('id') ? c.parentElement : null
    cells.push({
      id: wrap?.getAttribute('id') ?? c.getAttribute('id') ?? uid(),
      value: wrap?.getAttribute('label') ?? c.getAttribute('value') ?? '',
      style: c.getAttribute('style') ?? '',
      vertex: c.getAttribute('vertex') === '1',
      edge: c.getAttribute('edge') === '1',
      parent: c.getAttribute('parent') ?? '',
      source: c.getAttribute('source') ?? undefined,
      target: c.getAttribute('target') ?? undefined,
      geo: [...c.children].find((k) => k.tagName === 'mxGeometry') ?? null,
    })
  }
  const byId = new Map(cells.map((c) => [c.id, c]))
  const n = (e: Element | null, a: string, d = 0) => {
    const v = e?.getAttribute(a)
    const x = v === null || v === undefined ? NaN : Number(v)
    return Number.isFinite(x) ? x : d
  }

  const offsets = new Map<string, Pt>()
  const offsetOf = (id: string, seen = new Set<string>()): Pt => {
    const hit = offsets.get(id)
    if (hit) return hit
    const c = byId.get(id)
    if (!c || !c.vertex || seen.has(id)) return { x: 0, y: 0 }
    seen.add(id)
    const p = offsetOf(c.parent, seen)
    const o = { x: p.x + n(c.geo, 'x'), y: p.y + n(c.geo, 'y') }
    offsets.set(id, o)
    return o
  }

  const baseStyle = (map: StyleMap): Style => {
    const align: TextAlign = map.align === 'left' || map.align === 'right' ? map.align : 'center'
    return {
      ...defaultStyle(),
      sketch: map.sketch === '1',
      font: map.fontFamily && /mono|courier|consol/i.test(map.fontFamily) ? 'mono' : 'sans',
      fontSize: Number(map.fontSize) || 12,
      stroke: color(map.strokeColor, INK),
      strokeWidth: Number(map.strokeWidth) || 1.5,
      strokeStyle: map.dashed === '1' ? (map.dashPattern && /^1\s/.test(map.dashPattern) ? 'dotted' : 'dashed') : 'solid',
      opacity: map.opacity ? Math.max(0, Math.min(1, Number(map.opacity) / 100)) : 1,
      textAlign: align,
    }
  }

  const idMap = new Map<string, string>()
  const groupOf = new Map<string, string>()
  const out: El[] = []
  const edgeLabels = new Map<string, string[]>()

  for (const c of cells) {
    if (!c.vertex) continue
    const { shape, map } = parseStyle(c.style)
    const parent = byId.get(c.parent)
    if (parent?.edge) {
      if (c.style.includes('edgeLabel') || c.value) {
        const t = htmlToText(c.value)
        if (t) edgeLabels.set(parent.id, [...(edgeLabels.get(parent.id) ?? []), t])
      }
      continue
    }
    const o = offsetOf(c.id)
    const w = n(c.geo, 'width', 120)
    const h = n(c.geo, 'height', 60)
    const label = htmlToText(c.value)
    const style = baseStyle(map)
    const rotation = ((Number(map.rotation) || 0) * Math.PI) / 180
    let el: El | null = null
    if (shape === 'group') {
      groupOf.set(c.id, uid())
      continue
    }
    if (shape === 'swimlane' || map.container === '1' || shape === 'umlFrame') {
      el = createFrame(o.x, o.y, w, h, label || 'Frame')
    } else if (shape === 'image' || map.image) {
      let src = map.image ?? ''
      if (/^data:image\/[\w.+-]+,/.test(src)) src = src.replace(',', ';base64,')
      if (src.startsWith('data:image/')) el = createImage(o.x, o.y, w, h, src)
    } else if (shape === 'text' || shape === 'label' || (map.text === '1' && !map.fillColor)) {
      if (!label) continue
      const t = createText(o.x, o.y, label, { ...style, stroke: color(map.fontColor, INK) })
      t.style.textAlign = style.textAlign
      layoutWidget(t)
      if (style.textAlign === 'center') t.x = o.x + (w - t.w) / 2
      else if (style.textAlign === 'right') t.x = o.x + w - t.w
      t.y = o.y + (h - t.h) / 2
      el = t
    } else {
      el = createShape(shapeKind(shape, map), o.x, o.y, w, h, { ...style, fill: color(map.fillColor, '#ffffff') }, label)
    }
    if (!el) continue
    el.rotation = rotation
    idMap.set(c.id, el.id)
    out.push(el)
  }

  // members of draw.io groups share a group id, innermost first like our own grouping
  for (const c of cells) {
    const id = idMap.get(c.id)
    if (!id) continue
    const el = out.find((e) => e.id === id)!
    let p = byId.get(c.parent)
    const seen = new Set<string>()
    while (p && !seen.has(p.id)) {
      seen.add(p.id)
      const g = groupOf.get(p.id)
      if (g) el.groupIds.push(g)
      p = byId.get(p.parent)
    }
  }

  const centre = (id: string): Pt | null => {
    const e = out.find((x) => x.id === id)
    return e ? { x: e.x + e.w / 2, y: e.y + e.h / 2 } : null
  }

  for (const c of cells) {
    if (!c.edge) continue
    const { map } = parseStyle(c.style)
    const off = offsetOf(c.parent)
    const pt = (e: Element): Pt => ({ x: off.x + n(e, 'x'), y: off.y + n(e, 'y') })
    const kids = c.geo ? [...c.geo.children] : []
    const srcPt = kids.find((k) => k.tagName === 'mxPoint' && k.getAttribute('as') === 'sourcePoint')
    const tgtPt = kids.find((k) => k.tagName === 'mxPoint' && k.getAttribute('as') === 'targetPoint')
    const arr = kids.find((k) => k.tagName === 'Array' && k.getAttribute('as') === 'points')
    const way = arr ? [...arr.children].filter((k) => k.tagName === 'mxPoint').map(pt) : []
    const sId = c.source ? idMap.get(c.source) : undefined
    const tId = c.target ? idMap.get(c.target) : undefined
    const a = (sId && centre(sId)) || (srcPt && pt(srcPt)) || way[0]
    const b = (tId && centre(tId)) || (tgtPt && pt(tgtPt)) || way[way.length - 1]
    if (!a || !b) continue
    const style = baseStyle(map)
    style.stroke = color(map.strokeColor, INK)
    const conn: ConnectorEl = createConnector(a, b, style, true)
    conn.points = [a, ...way, b]
    if (sId) conn.start = { id: sId }
    if (tId) conn.end = { id: tId }
    const es = map.edgeStyle ?? ''
    conn.routing = /orthogonal|elbow|entityRelation/i.test(es) ? 'elbow' : map.curved === '1' ? 'curve' : 'straight'
    conn.endHead = head(map.endArrow, 'arrow')
    conn.startHead = head(map.startArrow, 'none')
    conn.text = [htmlToText(c.value), ...(edgeLabels.get(c.id) ?? [])].filter(Boolean).join('\n')
    const pg = byId.get(c.parent)
    if (pg && groupOf.has(pg.id)) conn.groupIds = [groupOf.get(pg.id)!]
    out.push(conn)
  }

  if (!out.length) throw new Error('The draw.io diagram has nothing to import')
  return [...out.filter((o) => o.type === 'frame'), ...out.filter((o) => o.type !== 'frame')]
}
