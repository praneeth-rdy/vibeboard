import type { Arrowhead, ConnectorEl, El, FontKind, Pt, Routing, ShapeKind, Style, TextAlign } from '../../model/types'
import { INK, createConnector, createFrame, createImage, createShape, createText, defaultStyle, layoutWidget, uid } from '../../model/factory'
import { rectFromPts, rotatePt } from '../../model/geometry'
import { textBlockSize } from '../../model/text'

type Raw = Record<string, any>
type Files = Record<string, { dataURL: string; mimeType?: string }>

const HEADS: Record<string, Arrowhead> = {
  arrow: 'arrow',
  triangle: 'triangle',
  triangle_outline: 'triangle',
  dot: 'dot',
  circle: 'dot',
  circle_outline: 'dot',
  bar: 'bar',
  diamond: 'diamond',
  diamond_outline: 'diamond',
  crowfoot_one: 'one',
  crowfoot_many: 'many',
  crowfoot_one_or_many: 'one-many',
  cardinality_one: 'one',
  cardinality_exactly_one: 'one-only',
  cardinality_many: 'many',
  cardinality_one_or_many: 'one-many',
  cardinality_zero_or_one: 'zero-one',
  cardinality_zero_or_many: 'zero-many',
}

const mapHead = (h: unknown, fallback: Arrowhead): Arrowhead => {
  if (h === undefined) return fallback
  if (h === null) return 'none'
  return HEADS[String(h)] ?? (fallback === 'none' ? 'arrow' : fallback)
}

const FONTS: Record<number, FontKind> = { 1: 'hand', 5: 'hand', 2: 'sans', 6: 'sans', 7: 'sans', 3: 'mono', 8: 'mono' }

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

export const normColor = (c: unknown, d: string) => {
  if (typeof c !== 'string' || !c.trim()) return d
  const v = c.trim().toLowerCase()
  if (v === '#1e1e1e' || v === '#000000' || v === '#000' || v === 'black') return INK
  return c.trim()
}

const fontSizeFor = (size: number, font: FontKind) => {
  const s = font === 'hand' ? size / 1.3 : size
  return Math.max(8, Math.round(s))
}

function styleOf(e: Raw, textSize?: number, textFont?: number): Style {
  const font = FONTS[num(textFont ?? e.fontFamily, 1)] ?? 'hand'
  const strokeStyle = e.strokeStyle === 'dashed' || e.strokeStyle === 'dotted' ? e.strokeStyle : 'solid'
  const align: TextAlign = e.textAlign === 'left' || e.textAlign === 'right' ? e.textAlign : 'center'
  return {
    ...defaultStyle(),
    stroke: normColor(e.strokeColor ?? e.color, INK),
    fill: normColor(e.backgroundColor ?? e.bgColor, 'transparent'),
    strokeWidth: num(e.strokeWidth, 2),
    strokeStyle,
    sketch: e.roughness !== 0,
    opacity: Math.max(0, Math.min(1, num(e.opacity, 100) / 100)),
    font,
    fontSize: fontSizeFor(num(textSize ?? e.fontSize, 20), font),
    textAlign: align,
  }
}

const SHAPES: Record<string, ShapeKind> = { rectangle: 'rect', ellipse: 'ellipse', diamond: 'diamond' }

export function fromExcalidraw(data: unknown, files?: Files): El[] {
  let raw: unknown[] = []
  let allFiles: Files = { ...(files ?? {}) }
  if (Array.isArray(data)) raw = data
  else if (data && typeof data === 'object') {
    const d = data as Raw
    if (Array.isArray(d.elements)) raw = d.elements
    if (d.files && typeof d.files === 'object') allFiles = { ...d.files, ...allFiles }
  }
  const items = raw.filter((e): e is Raw => !!e && typeof e === 'object' && !(e as Raw).isDeleted)

  const oldIds = new Map<Raw, string>()
  for (const e of items) oldIds.set(e, typeof e.id === 'string' && e.id ? e.id : uid())
  const byOld = new Map<string, Raw>()
  for (const e of items) byOld.set(oldIds.get(e)!, e)

  // text bound inside a container (shape or arrow) becomes that element's label
  const boundText = new Map<string, Raw>()
  const mergedText = new Map<string, string>()
  for (const e of items) {
    if (e.type !== 'text' || typeof e.containerId !== 'string') continue
    const c = byOld.get(e.containerId)
    if (c && (c.type in SHAPES || c.type === 'arrow' || c.type === 'line') && !boundText.has(e.containerId)) {
      boundText.set(e.containerId, e)
      mergedText.set(oldIds.get(e)!, e.containerId)
    }
  }

  const newIds = new Map<string, string>()
  for (const e of items) {
    const old = oldIds.get(e)!
    if (!mergedText.has(old)) newIds.set(old, uid())
  }
  const groupMap = new Map<string, string>()
  const mapGroups = (e: Raw) => {
    const gs: string[] = Array.isArray(e.groupIds) ? e.groupIds.filter((g: unknown) => typeof g === 'string') : []
    if (typeof e.groupId === 'string' && !gs.includes(e.groupId)) gs.push(e.groupId)
    return gs.map((g) => {
      if (!groupMap.has(g)) groupMap.set(g, uid())
      return groupMap.get(g)!
    })
  }
  const resolveBinding = (b: unknown): { id: string } | undefined => {
    if (!b || typeof b !== 'object') return undefined
    const r = b as Raw
    const old = typeof r.elementId === 'string' ? r.elementId : typeof r.id === 'string' ? r.id : undefined
    if (!old) return undefined
    const target = mergedText.get(old) ?? old
    const id = newIds.get(target)
    const t = byOld.get(target)
    if (!id || !t || t.type === 'arrow' || t.type === 'line') return undefined
    return { id }
  }

  const out: El[] = []
  const frames: { el: El; raw: Raw }[] = []
  for (const e of items) {
    const old = oldIds.get(e)!
    const id = newIds.get(old)
    if (!id) continue
    const x = num(e.x, 0)
    const y = num(e.y, 0)
    const rotation = num(e.angle, 0)
    let el: El | null = null

    if (e.type in SHAPES || e.type === 'embeddable' || e.type === 'iframe') {
      const bt = boundText.get(old)
      const label = bt ? String(bt.text ?? bt.originalText ?? '') : e.label ? String(e.label.text ?? '') : e.type === 'embeddable' || e.type === 'iframe' ? String(e.link ?? '') : ''
      const style = styleOf(e, bt?.fontSize ?? e.label?.fontSize, bt?.fontFamily)
      if (bt) style.textAlign = bt.textAlign === 'left' || bt.textAlign === 'right' ? bt.textAlign : 'center'
      let w = num(e.width, NaN)
      let h = num(e.height, NaN)
      if (!(w > 0) || !(h > 0)) {
        const tb = label ? textBlockSize(label, style.font, style.fontSize) : { w: 60, h: 60 }
        if (!(w > 0)) w = tb.w + 40
        if (!(h > 0)) h = tb.h + 40
      }
      const kind: ShapeKind = e.type === 'rectangle' && e.roundness ? 'rounded' : (SHAPES[e.type] ?? 'rect')
      el = createShape(kind, x, y, w, h, style, label)
    } else if (e.type === 'text') {
      const style = styleOf(e)
      const t = createText(x, y, String(e.text ?? e.originalText ?? ''), style)
      t.style.textAlign = style.textAlign
      layoutWidget(t)
      const ow = num(e.width, NaN)
      const oh = num(e.height, NaN)
      if (ow > 0) {
        if (style.textAlign === 'center') t.x = x + (ow - t.w) / 2
        else if (style.textAlign === 'right') t.x = x + ow - t.w
      }
      if (oh > 0) t.y = y + (oh - t.h) / 2
      el = t
    } else if (e.type === 'freedraw') {
      const pts: [number, number][] = Array.isArray(e.points) ? e.points.filter((p: unknown) => Array.isArray(p) && p.length >= 2) : []
      if (pts.length) {
        const pressures: unknown[] = Array.isArray(e.pressures) ? e.pressures : []
        const bb = rectFromPts(pts.map(([px, py]) => ({ x: px, y: py })))
        el = {
          id,
          type: 'freedraw',
          x: x + bb.x,
          y: y + bb.y,
          w: Math.max(1, bb.w),
          h: Math.max(1, bb.h),
          rotation,
          groupIds: [],
          style: styleOf(e),
          points: pts.map(([px, py], i) => [px - bb.x, py - bb.y, e.simulatePressure ? 0.5 : num(pressures[i], 0.5)]),
        }
      }
    } else if (e.type === 'arrow' || e.type === 'line') {
      const rel: [number, number][] = Array.isArray(e.points)
        ? e.points.filter((p: unknown) => Array.isArray(p) && p.length >= 2)
        : typeof e.startX === 'number'
          ? [
              [e.startX - x, num(e.startY, 0) - y],
              [num(e.endX, 0) - x, num(e.endY, 0) - y],
            ]
          : [
              [0, 0],
              [num(e.width, 100), num(e.height, 0)],
            ]
      let pts: Pt[] = rel.map(([px, py]) => ({ x: x + px, y: y + py }))
      if (pts.length < 2) continue
      if (rotation) {
        const bb = rectFromPts(pts)
        const c = { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 }
        pts = pts.map((p) => rotatePt(p, c, rotation))
      }
      const bt = boundText.get(old)
      const style = styleOf(e, bt?.fontSize ?? e.label?.fontSize, bt?.fontFamily)
      const c: ConnectorEl = createConnector(pts[0], pts[pts.length - 1], style, e.type === 'arrow')
      c.points = pts
      const routing: Routing = e.elbowed ? 'elbow' : e.roundness && pts.length > 2 ? 'curve' : 'straight'
      c.routing = routing
      c.startHead = mapHead(e.startArrowhead, 'none')
      c.endHead = mapHead(e.endArrowhead, e.type === 'arrow' ? 'arrow' : 'none')
      c.start = resolveBinding(e.startBinding ?? e.start)
      c.end = resolveBinding(e.endBinding ?? e.end)
      if (!c.start) delete c.start
      if (!c.end) delete c.end
      c.text = bt ? String(bt.text ?? bt.originalText ?? '') : e.label ? String(e.label.text ?? '') : ''
      el = c
    } else if (e.type === 'image') {
      const f = typeof e.fileId === 'string' ? allFiles[e.fileId] : undefined
      if (f && typeof f.dataURL === 'string' && f.dataURL.startsWith('data:image/')) {
        el = createImage(x, y, num(e.width, 200), num(e.height, 200), f.dataURL)
        el.style.opacity = Math.max(0, Math.min(1, num(e.opacity, 100) / 100))
      }
    } else if (e.type === 'frame' || e.type === 'magicframe') {
      el = createFrame(x, y, num(e.width, 0), num(e.height, 0), typeof e.name === 'string' && e.name ? e.name : 'Frame')
      frames.push({ el, raw: e })
    }

    if (!el) continue
    el.id = id
    el.rotation = el.type === 'connector' ? 0 : rotation
    el.groupIds = mapGroups(e)
    out.push(el)
  }

  // skeleton frames may only list children, not their size
  for (const { el, raw: e } of frames) {
    if (el.w > 0 && el.h > 0) continue
    const kids = new Set<string>()
    if (Array.isArray(e.children)) for (const k of e.children) if (newIds.has(k)) kids.add(newIds.get(k)!)
    for (const it of items) if (it.frameId === oldIds.get(e) && newIds.has(oldIds.get(it)!)) kids.add(newIds.get(oldIds.get(it)!)!)
    const rects = out.filter((o) => kids.has(o.id)).flatMap((o) => (o.type === 'connector' ? o.points : [{ x: o.x, y: o.y }, { x: o.x + o.w, y: o.y + o.h }]))
    if (rects.length) {
      const bb = rectFromPts(rects)
      el.x = bb.x - 20
      el.y = bb.y - 20
      el.w = bb.w + 40
      el.h = bb.h + 40
    } else {
      el.w = el.w || 400
      el.h = el.h || 300
    }
  }
  // frames sit behind their contents
  return [...out.filter((o) => o.type === 'frame'), ...out.filter((o) => o.type !== 'frame')]
}
