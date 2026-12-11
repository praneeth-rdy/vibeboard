import { useEffect, useState } from 'react'
import { useBoard } from '../model/store'
import { useUi, worldToScreen } from './ui'
import { center, getBounds, pointAlong, resolveConnector, rotatePt, unionRects } from '../model/geometry'
import { isAutoHeight, isAutoSized } from '../model/factory'
import type { Pt } from '../model/types'

// follows the theme: Indigo on light, Periwinkle on dark
const ACCENT = 'var(--accent)'

export function Overlay() {
  const elements = useBoard((s) => s.elements)
  const selection = useBoard((s) => s.selection)
  const vp = useBoard((s) => s.viewport)
  const editing = useBoard((s) => s.editing)
  const tool = useBoard((s) => s.tool)
  const size = useUi((s) => s.size)
  const marquee = useUi((s) => s.marquee)
  const guides = useUi((s) => s.guides)
  const bindTarget = useUi((s) => s.bindTarget)
  const laser = useUi((s) => s.laser)

  // animate laser fade-out
  const [, tick] = useState(0)
  useEffect(() => {
    if (!laser.length) return
    let raf = 0
    const loop = () => {
      const now = performance.now()
      const alive = useUi.getState().laser.filter((p) => now - p.t < 700)
      if (alive.length !== useUi.getState().laser.length) useUi.getState().set({ laser: alive })
      tick((n) => n + 1)
      if (alive.length) raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [laser.length > 0])

  const S = (p: Pt) => worldToScreen(p, vp)
  const sel = selection.map((id) => elements[id]).filter(Boolean)
  const parts: React.ReactNode[] = []

  if (tool === 'select' && sel.length) {
    if (sel.length === 1 && sel[0].type === 'connector') {
      const c = sel[0]
      const pts = resolveConnector(c, elements)
      if (pts.length >= 2) {
        const sp = pts.map(S)
        parts.push(<polyline key="cl" points={sp.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={ACCENT} strokeWidth={1} strokeDasharray="4 3" />)
        if (!c.locked) {
          const mid = S(c.points.length > 2 ? c.points[Math.floor(c.points.length / 2)] : pointAlong(pts, 0.5))
          parts.push(<Handle key="s" p={sp[0]} name="conn-start" round />)
          parts.push(<Handle key="e" p={sp[sp.length - 1]} name="conn-end" round />)
          if (c.routing !== 'elbow') parts.push(<Handle key="m" p={mid} name="conn-mid" round small />)
        }
      }
    } else if (sel.length === 1) {
      const el = sel[0]
      const c = center(el)
      const corners = [
        { x: el.x, y: el.y },
        { x: el.x + el.w, y: el.y },
        { x: el.x + el.w, y: el.y + el.h },
        { x: el.x, y: el.y + el.h },
      ].map((p) => S(rotatePt(p, c, el.rotation)))
      parts.push(<polygon key="box" points={corners.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={ACCENT} strokeWidth={1.5} />)
      if (!el.locked && !editing) {
        const local = (fx: number, fy: number) => S(rotatePt({ x: el.x + el.w * fx, y: el.y + el.h * fy }, c, el.rotation))
        const all: [string, number, number][] = [
          ['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5],
        ]
        let hs = all
        if (isAutoSized(el)) hs = []
        else if (isAutoHeight(el)) hs = all.filter(([n]) => n === 'e' || n === 'w')
        else if (el.type === 'text') hs = all.filter(([n]) => n.length === 2)
        const tiny = el.w * vp.zoom < 24 || el.h * vp.zoom < 24
        for (const [n, fx, fy] of hs) {
          if (tiny && n.length === 1) continue
          parts.push(<Handle key={n} p={local(fx, fy)} name={n} rot={el.rotation} />)
        }
        if (el.type !== 'frame') {
          const top = local(0.5, 0)
          const dir = rotatePt({ x: 0, y: -24 }, { x: 0, y: 0 }, el.rotation)
          const rp = { x: top.x + dir.x, y: top.y + dir.y }
          parts.push(<line key="rl" x1={top.x} y1={top.y} x2={rp.x} y2={rp.y} stroke={ACCENT} strokeWidth={1} />)
          parts.push(<Handle key="rot" p={rp} name="rotate" round />)
        }
      }
      if (el.locked) {
        const p = corners[1]
        parts.push(
          <text key="lock" x={p.x + 4} y={p.y - 4} fontSize={12} fill={ACCENT}>
            🔒
          </text>,
        )
      }
    } else {
      const bb = unionRects(sel.map((e) => getBounds(e, elements)))!
      for (const e of sel) {
        const b = getBounds(e, elements)
        const a = S(b)
        parts.push(<rect key={'b' + e.id} x={a.x} y={a.y} width={b.w * vp.zoom} height={b.h * vp.zoom} fill="none" stroke={ACCENT} strokeOpacity={0.4} strokeWidth={1} />)
      }
      const a = S(bb)
      const w = bb.w * vp.zoom
      const h = bb.h * vp.zoom
      parts.push(<rect key="mb" x={a.x} y={a.y} width={w} height={h} fill="none" stroke={ACCENT} strokeWidth={1.5} strokeDasharray="5 4" />)
      if (!sel.some((e) => e.locked)) {
        for (const [n, fx, fy] of [['nw', 0, 0], ['ne', 1, 0], ['se', 1, 1], ['sw', 0, 1]] as const) {
          parts.push(<Handle key={n} p={{ x: a.x + w * fx, y: a.y + h * fy }} name={n} rot={0} />)
        }
      }
    }
  }
  // selection handles fade in (settle, 180ms) each time the selection changes; they never bounce
  if (parts.length) {
    const sel = parts.splice(0)
    parts.push(
      <g key={'sel:' + selection.join(',')} className="fade-in">
        {sel}
      </g>,
    )
  }

  if (bindTarget && elements[bindTarget]) {
    const b = getBounds(elements[bindTarget], elements)
    const a = S(b)
    parts.push(<rect key="bind" x={a.x - 4} y={a.y - 4} width={b.w * vp.zoom + 8} height={b.h * vp.zoom + 8} rx={8} fill={ACCENT} fillOpacity={0.08} stroke={ACCENT} strokeWidth={2} />)
  }

  if (marquee) {
    const a = S(marquee)
    parts.push(<rect key="mq" x={a.x} y={a.y} width={marquee.w * vp.zoom} height={marquee.h * vp.zoom} fill={ACCENT} fillOpacity={0.08} stroke={ACCENT} strokeWidth={1} />)
  }

  guides.forEach((g, i) => {
    if (g.x !== undefined) {
      const sx = g.x * vp.zoom + vp.x
      parts.push(<line key={'gx' + i} x1={sx} x2={sx} y1={0} y2={size.h} stroke="#5C4B8A" strokeWidth={1} />)
    }
    if (g.y !== undefined) {
      const sy = g.y * vp.zoom + vp.y
      parts.push(<line key={'gy' + i} x1={0} x2={size.w} y1={sy} y2={sy} stroke="#5C4B8A" strokeWidth={1} />)
    }
  })

  if (laser.length > 1) {
    const now = performance.now()
    for (let i = 1; i < laser.length; i++) {
      const a = S(laser[i - 1])
      const b = S(laser[i])
      const life = 1 - (now - laser[i].t) / 700
      if (life <= 0) continue
      parts.push(<line key={'l' + i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#D64545" strokeWidth={5 * life + 1} strokeLinecap="round" opacity={life} />)
    }
  }

  return (
    <svg className="overlay-svg pointer-events-none absolute inset-0" width={size.w} height={size.h}>
      {parts}
    </svg>
  )
}

const CURSOR: Record<string, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
  rotate: 'grab',
}

function Handle({ p, name, round, small, rot = 0 }: { p: Pt; name: string; round?: boolean; small?: boolean; rot?: number }) {
  const s = small ? 8 : 10
  const cursor = CURSOR[name] ?? 'move'
  if (round)
    return <circle data-handle={name} cx={p.x} cy={p.y} r={s / 2 + 1} fill="#fff" stroke={ACCENT} strokeWidth={1.5} style={{ pointerEvents: 'all', cursor }} />
  return (
    <rect
      data-handle={name}
      x={p.x - s / 2}
      y={p.y - s / 2}
      width={s}
      height={s}
      rx={2.5}
      fill="#fff"
      stroke={ACCENT}
      strokeWidth={1.5}
      transform={rot ? `rotate(${(rot * 180) / Math.PI} ${p.x} ${p.y})` : undefined}
      style={{ pointerEvents: 'all', cursor }}
    />
  )
}
