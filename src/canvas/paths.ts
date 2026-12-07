import rough from 'roughjs'
import { getStroke } from 'perfect-freehand'
import type { Arrowhead, ShapeKind, StrokeStyle } from '../model/types'

type P = [number, number]

const gen = rough.generator()

export function shapePolygon(kind: ShapeKind, w: number, h: number): P[] | null {
  switch (kind) {
    case 'diamond':
      return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]
    case 'triangle':
      return [[w / 2, 0], [w, h], [0, h]]
    case 'hexagon':
      return [[w * 0.25, 0], [w * 0.75, 0], [w, h / 2], [w * 0.75, h], [w * 0.25, h], [0, h / 2]]
    case 'parallelogram':
      return [[w * 0.2, 0], [w, 0], [w * 0.8, h], [0, h]]
    case 'star': {
      const pts: P[] = []
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5
        const r = i % 2 ? 0.4 : 1
        pts.push([w / 2 + (Math.cos(a) * r * w) / 2, h / 2 + (Math.sin(a) * r * h) / 2 + h * 0.05])
      }
      return pts
    }
    case 'cloud': {
      const pts: P[] = []
      const n = 96
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const bump = 0.86 + 0.14 * Math.sqrt(Math.abs(Math.sin(a * 3.5)))
        pts.push([w / 2 + (Math.cos(a) * bump * w) / 2, h / 2 + (Math.sin(a) * bump * h) / 2])
      }
      return pts
    }
    default:
      return null
  }
}

const polyD = (pts: P[]) => 'M' + pts.map((p) => `${r2(p[0])},${r2(p[1])}`).join(' L') + ' Z'
const r2 = (n: number) => Math.round(n * 100) / 100

/** Clean (non-sketchy) outline path in local coordinates. */
export function shapePath(kind: ShapeKind, w: number, h: number): string {
  const poly = shapePolygon(kind, w, h)
  if (poly) return polyD(poly)
  switch (kind) {
    case 'ellipse':
      return `M0,${h / 2} A${w / 2},${h / 2} 0 1 1 ${w},${h / 2} A${w / 2},${h / 2} 0 1 1 0,${h / 2} Z`
    case 'rounded': {
      const r = Math.min(24, w / 4, h / 4)
      return `M${r},0 H${w - r} Q${w},0 ${w},${r} V${h - r} Q${w},${h} ${w - r},${h} H${r} Q0,${h} 0,${h - r} V${r} Q0,0 ${r},0 Z`
    }
    case 'cylinder': {
      const ry = Math.min(h * 0.15, 20)
      return `M0,${ry} A${w / 2},${ry} 0 0 1 ${w},${ry} V${h - ry} A${w / 2},${ry} 0 0 1 0,${h - ry} Z`
    }
    default:
      return `M0,0 H${w} V${h} H0 Z`
  }
}

/** Extra detail strokes (e.g. the cylinder's top rim). */
export function shapeDetail(kind: ShapeKind, w: number, h: number): string | null {
  if (kind === 'cylinder') {
    const ry = Math.min(h * 0.15, 20)
    return `M0,${ry} A${w / 2},${ry} 0 0 0 ${w},${ry}`
  }
  return null
}

export const dashArray = (s: StrokeStyle, sw: number): number[] | undefined =>
  s === 'dashed' ? [sw * 4, sw * 3] : s === 'dotted' ? [0.1, sw * 2.5] : undefined

export interface RoughOpts {
  seed: number
  stroke: string
  strokeWidth: number
  strokeStyle: StrokeStyle
}

const roughCache = new Map<string, string[]>()

function roughOptions(o: RoughOpts) {
  return {
    seed: o.seed || 1,
    roughness: 1.1,
    bowing: 1,
    stroke: o.stroke,
    strokeWidth: o.strokeWidth,
    strokeLineDash: dashArray(o.strokeStyle, o.strokeWidth),
    disableMultiStroke: o.strokeStyle !== 'solid',
    preserveVertices: false,
  }
}

function cached(key: string, make: () => string[]) {
  let v = roughCache.get(key)
  if (!v) {
    v = make()
    if (roughCache.size > 4000) roughCache.clear()
    roughCache.set(key, v)
  }
  return v
}

/** Sketchy stroke paths for a shape outline (local coordinates). */
export function roughShape(kind: ShapeKind, w: number, h: number, o: RoughOpts): string[] {
  const key = `s|${kind}|${r2(w)}|${r2(h)}|${o.seed}|${o.strokeWidth}|${o.strokeStyle}`
  return cached(key, () => {
    const opts = roughOptions(o)
    const poly = shapePolygon(kind, w, h)
    let d
    if (kind === 'rect') d = gen.rectangle(0, 0, w, h, opts)
    else if (kind === 'ellipse') d = gen.ellipse(w / 2, h / 2, w, h, opts)
    else if (poly && kind !== 'cloud') d = gen.polygon(poly, opts)
    else if (kind === 'cloud' && poly) d = gen.curve([...poly, poly[0]], opts)
    else d = gen.path(shapePath(kind, w, h), opts)
    const out = gen.toPaths(d).map((p) => p.d)
    const detail = shapeDetail(kind, w, h)
    if (detail) out.push(...gen.toPaths(gen.path(detail, opts)).map((p) => p.d))
    return out
  })
}

export function roughLine(points: P[], curve: boolean, o: RoughOpts): string[] {
  const key = `l|${curve}|${points.map((p) => `${r2(p[0])},${r2(p[1])}`).join(';')}|${o.seed}|${o.strokeWidth}|${o.strokeStyle}`
  return cached(key, () => {
    const opts = roughOptions(o)
    const d = curve && points.length > 2 ? gen.curve(points, opts) : gen.linearPath(points, opts)
    return gen.toPaths(d).map((p) => p.d)
  })
}

/* ---------------- freehand ---------------- */

export function freehandPath(points: [number, number, number][], size: number, highlighter = false): string {
  const hasPressure = points.some((p) => p[2] !== 0.5 && p[2] > 0)
  const outline = getStroke(points, {
    size: highlighter ? size * 3 : size * 2.2,
    thinning: highlighter ? 0 : 0.55,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: !hasPressure && !highlighter,
    last: true,
  })
  if (!outline.length) return ''
  const d = outline.reduce(
    (acc: (string | number)[], [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length]
      acc.push(r2(x0), r2(y0), r2((x0 + x1) / 2), r2((y0 + y1) / 2))
      return acc
    },
    ['M', ...outline[0].map(r2), 'Q'],
  )
  return d.join(' ') + ' Z'
}

/* ---------------- arrowheads ---------------- */

export interface HeadShape {
  d: string
  filled: boolean
}

/** Arrowhead geometry at point (x, y) pointing along angle a (radians). */
export function arrowhead(kind: Arrowhead, x: number, y: number, a: number, sw: number): HeadShape[] {
  if (kind === 'none') return []
  const s = 10 + sw * 2.5
  const pt = (dx: number, dy: number) => {
    // dx along the line (negative = back), dy perpendicular
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    return `${r2(x + dx * cos - dy * sin)},${r2(y + dx * sin + dy * cos)}`
  }
  const bar = (at: number, half = s * 0.6) => ({ d: `M${pt(-at, -half)} L${pt(-at, half)}`, filled: false })
  const crow = { d: `M${pt(-s, 0)} L${pt(0, -s * 0.6)} M${pt(-s, 0)} L${pt(0, 0)} M${pt(-s, 0)} L${pt(0, s * 0.6)}`, filled: false }
  const circle = (at: number) => {
    const r = s * 0.32
    return { d: `M${pt(-at - r, 0)} A${r},${r} 0 1 0 ${pt(-at + r, 0)} A${r},${r} 0 1 0 ${pt(-at - r, 0)}`, filled: false }
  }
  switch (kind) {
    case 'arrow':
      return [{ d: `M${pt(-s, -s * 0.5)} L${pt(0, 0)} L${pt(-s, s * 0.5)}`, filled: false }]
    case 'triangle':
      return [{ d: `M${pt(-s, -s * 0.5)} L${pt(0, 0)} L${pt(-s, s * 0.5)} Z`, filled: true }]
    case 'diamond':
      return [{ d: `M${pt(0, 0)} L${pt(-s * 0.7, -s * 0.4)} L${pt(-s * 1.4, 0)} L${pt(-s * 0.7, s * 0.4)} Z`, filled: true }]
    case 'dot': {
      const r = s * 0.3
      return [{ d: `M${pt(-r * 2, 0)} A${r},${r} 0 1 0 ${pt(0, 0)} A${r},${r} 0 1 0 ${pt(-r * 2, 0)}`, filled: true }]
    }
    case 'bar':
      return [bar(0)]
    case 'one':
      return [bar(s * 0.5)]
    case 'one-only':
      return [bar(s * 0.5), bar(s * 0.9)]
    case 'many':
      return [crow]
    case 'one-many':
      return [crow, bar(s * 1.2)]
    case 'zero-many':
      return [crow, circle(s * 1.45)]
    case 'zero-one':
      return [bar(s * 0.5), circle(s * 1.1)]
  }
}
