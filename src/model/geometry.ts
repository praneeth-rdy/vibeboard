import type { ConnectorEl, El, Pt, Rect } from './types'

export const rotatePt = (p: Pt, c: Pt, a: number): Pt => {
  if (!a) return { ...p }
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const dx = p.x - c.x
  const dy = p.y - c.y
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos }
}

export const center = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

export const rectFromPts = (pts: Pt[]): Rect => {
  if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of pts) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

export const unionRects = (rs: Rect[]): Rect | null => {
  if (!rs.length) return null
  return rectFromPts(rs.flatMap((r) => [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
  ]))
}

export const rectsIntersect = (a: Rect, b: Rect) =>
  a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y

export const rectContains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h

export const expand = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m })

/** Axis-aligned bounds of a (possibly rotated) element. Connectors need the scene to resolve bindings. */
export function getBounds(el: El, els?: Record<string, El>): Rect {
  if (el.type === 'connector') return rectFromPts(resolveConnector(el, els ?? {}))
  const r = { x: el.x, y: el.y, w: el.w, h: el.h }
  if (!el.rotation) return r
  const c = center(r)
  return rectFromPts(
    [
      { x: r.x, y: r.y },
      { x: r.x + r.w, y: r.y },
      { x: r.x + r.w, y: r.y + r.h },
      { x: r.x, y: r.y + r.h },
    ].map((p) => rotatePt(p, c, el.rotation)),
  )
}

/** Point on the outline of `el` along the ray from its centre towards `toward`. */
export function boundaryPoint(el: El, toward: Pt, gap = 4): Pt {
  const r = { x: el.x, y: el.y, w: el.w, h: el.h }
  const c = center(r)
  const t = rotatePt(toward, c, -el.rotation)
  let dx = t.x - c.x
  let dy = t.y - c.y
  if (dx === 0 && dy === 0) dy = -1
  const hw = r.w / 2 + gap
  const hh = r.h / 2 + gap
  let k: number
  const isEllipse = (el.type === 'shape' && (el.kind === 'ellipse' || el.kind === 'cloud')) || (el.type === 'logic' && (el.gate === 'IN' || el.gate === 'OUT'))
  const isDiamond = el.type === 'shape' && el.kind === 'diamond'
  if (isEllipse) {
    k = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh))
  } else if (isDiamond) {
    k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
  } else {
    k = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9))
  }
  const p = { x: c.x + dx * k, y: c.y + dy * k }
  return rotatePt(p, c, el.rotation)
}

export type Side = 'left' | 'right' | 'top' | 'bottom'

function sideTowards(el: El, toward: Pt): Side {
  const c = center(el)
  const dx = (toward.x - c.x) / Math.max(el.w, 1)
  const dy = (toward.y - c.y) / Math.max(el.h, 1)
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

function sideMid(el: El, s: Side, gap = 4): Pt {
  switch (s) {
    case 'left':
      return { x: el.x - gap, y: el.y + el.h / 2 }
    case 'right':
      return { x: el.x + el.w + gap, y: el.y + el.h / 2 }
    case 'top':
      return { x: el.x + el.w / 2, y: el.y - gap }
    case 'bottom':
      return { x: el.x + el.w / 2, y: el.y + el.h + gap }
  }
}

const isBindable = (el: El | undefined): el is El => !!el && el.type !== 'connector' && el.type !== 'freedraw'

/**
 * Resolve the polyline a connector should draw through, applying bindings.
 * Elbow connectors are routed orthogonally between side midpoints.
 */
export function resolveConnector(c: ConnectorEl, els: Record<string, El>): Pt[] {
  const pts = c.points.map((p) => ({ ...p }))
  if (pts.length < 2) return pts
  const s = c.start ? els[c.start.id] : undefined
  const e = c.end ? els[c.end.id] : undefined
  const sb = isBindable(s) ? s : undefined
  const eb = isBindable(e) ? e : undefined
  const n = pts.length

  if (c.routing === 'elbow') {
    const startRef = eb ? center(eb) : pts[n - 1]
    const endRef = sb ? center(sb) : pts[0]
    const sSide = sb ? sideTowards(sb, startRef) : undefined
    const eSide = eb ? sideTowards(eb, endRef) : undefined
    const a = sb && sSide ? sideMid(sb, sSide) : pts[0]
    const b = eb && eSide ? sideMid(eb, eSide) : pts[n - 1]
    const horizontal = (s?: Side) => s === 'left' || s === 'right'
    const sH = sSide ? horizontal(sSide) : Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)
    const eH = eSide ? horizontal(eSide) : sH
    if (sH && eH) {
      const mx = (a.x + b.x) / 2
      return dedupe([a, { x: mx, y: a.y }, { x: mx, y: b.y }, b])
    }
    if (!sH && !eH) {
      const my = (a.y + b.y) / 2
      return dedupe([a, { x: a.x, y: my }, { x: b.x, y: my }, b])
    }
    if (sH && !eH) return dedupe([a, { x: b.x, y: a.y }, b])
    return dedupe([a, { x: a.x, y: b.y }, b])
  }

  if (sb) {
    const ref = n > 2 ? pts[1] : eb ? center(eb) : pts[n - 1]
    pts[0] = boundaryPoint(sb, ref)
  }
  if (eb) {
    const ref = n > 2 ? pts[n - 2] : sb ? center(sb) : pts[0]
    pts[n - 1] = boundaryPoint(eb, ref)
  }
  return pts
}

function dedupe(pts: Pt[]): Pt[] {
  return pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 0.5)
}

/** SVG path for a polyline/curve through points. */
export function connectorPath(pts: Pt[], routing: ConnectorEl['routing']): string {
  if (pts.length < 2) return ''
  if (routing === 'curve' && pts.length > 2) {
    // Catmull-Rom -> cubic Bezier
    let d = `M${pts[0].x},${pts[0].y}`
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i]
      const p1 = pts[i]
      const p2 = pts[i + 1]
      const p3 = pts[i + 2] ?? p2
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
      const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
      d += ` C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`
    }
    return d
  }
  if (routing === 'elbow' && pts.length > 2) {
    // rounded corners
    const r = 10
    let d = `M${pts[0].x},${pts[0].y}`
    for (let i = 1; i < pts.length - 1; i++) {
      const prev = pts[i - 1]
      const cur = pts[i]
      const next = pts[i + 1]
      const r1 = Math.min(r, dist(prev, cur) / 2, dist(cur, next) / 2)
      const a = towards(cur, prev, r1)
      const b = towards(cur, next, r1)
      d += ` L${a.x},${a.y} Q${cur.x},${cur.y} ${b.x},${b.y}`
    }
    const last = pts[pts.length - 1]
    return d + ` L${last.x},${last.y}`
  }
  return 'M' + pts.map((p) => `${p.x},${p.y}`).join(' L')
}

const towards = (from: Pt, to: Pt, len: number): Pt => {
  const d = dist(from, to) || 1
  return { x: from.x + ((to.x - from.x) / d) * len, y: from.y + ((to.y - from.y) / d) * len }
}

/** Angle of the path's last segment at an endpoint (pointing outward). */
export function endAngle(pts: Pt[], atStart: boolean): number {
  if (pts.length < 2) return 0
  const [a, b] = atStart ? [pts[1], pts[0]] : [pts[pts.length - 2], pts[pts.length - 1]]
  return Math.atan2(b.y - a.y, b.x - a.x)
}

/** Point along polyline at fraction t of total length. */
export function pointAlong(pts: Pt[], t = 0.5): Pt {
  if (pts.length === 1) return pts[0]
  let total = 0
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i])
  let target = total * t
  for (let i = 1; i < pts.length; i++) {
    const seg = dist(pts[i - 1], pts[i])
    if (target <= seg) {
      const k = seg ? target / seg : 0
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k }
    }
    target -= seg
  }
  return pts[pts.length - 1]
}

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  if (!l2) return dist(p, a)
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2
  t = Math.max(0, Math.min(1, t))
  return dist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
}

export function hashSeed(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % 2 ** 31
}
