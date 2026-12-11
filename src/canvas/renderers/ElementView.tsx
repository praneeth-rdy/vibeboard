import { memo, type ReactNode } from 'react'
import type {
  ConnectorEl,
  El,
  FrameEl,
  FreedrawEl,
  HabitEl,
  ImageEl,
  LogicEl,
  MindNodeEl,
  ShapeEl,
  StickyEl,
  Style,
  TableEl,
  TextEl,
  TodoEl,
} from '../../model/types'
import { FONT_FAMILY, ellipsize, fontScale, lineHeight, wrap } from '../../model/text'
import { connectorPath, endAngle, hashSeed, pointAlong, resolveConnector } from '../../model/geometry'
import { arrowhead, dashArray, freehandPath, roughLine, roughShape, shapePath } from '../paths'
import { HABIT, TABLE, TODO } from '../../model/factory'
import { gatePath } from '../logic'
import { landing } from '../ui'

export type RenderMode = 'live' | 'export'

export interface ViewProps {
  el: El
  els: Record<string, El>
  mode: RenderMode
  selected?: boolean
  logic?: Map<string, boolean>
  /** hide text while it is being edited inline */
  editingField?: string | null
}

export const ACCENT = '#2E4A9E'
const MUTED = '#7A7D85'

/* ------------------------------------------------------------------ */

function TextBlock(props: {
  text: string
  x: number
  y: number
  w: number
  h: number
  style: Style
  color?: string
  valign?: 'top' | 'middle'
  pad?: number
  weight?: number
  editKey?: string
  hidden?: boolean
  wrapWidth?: number
}) {
  const { text, x, y, w, h, style, valign = 'middle', pad = 8, weight = 400, editKey, hidden } = props
  const { font, fontSize, textAlign } = style
  const lines = text ? wrap(text, font, fontSize, props.wrapWidth ?? Math.max(10, w - pad * 2), weight) : []
  const lh = lineHeight(font, fontSize)
  const total = lines.length * lh
  const top = valign === 'middle' ? y + (h - total) / 2 : y + pad
  const tx = textAlign === 'left' ? x + pad : textAlign === 'right' ? x + w - pad : x + w / 2
  const anchor = textAlign === 'left' ? 'start' : textAlign === 'right' ? 'end' : 'middle'
  return (
    <>
      {editKey && <rect data-edit={editKey} x={x} y={y} width={Math.max(w, 1)} height={Math.max(h, 1)} fill="transparent" />}
      {!hidden && lines.length > 0 && (
        <text
          fontFamily={FONT_FAMILY[font]}
          fontSize={fontSize * fontScale(font)}
          fontWeight={weight}
          fill={props.color ?? style.stroke}
          textAnchor={anchor}
          style={{ whiteSpace: 'pre', pointerEvents: 'none', userSelect: 'none' }}
        >
          {lines.map((l, i) => (
            <tspan key={i} x={tx} y={top + lh * (i + 0.5)} dominantBaseline="central">
              {l || ' '}
            </tspan>
          ))}
        </text>
      )}
    </>
  )
}

const strokeProps = (s: Style) => ({
  stroke: s.stroke,
  strokeWidth: s.strokeWidth,
  strokeDasharray: dashArray(s.strokeStyle, s.strokeWidth)?.join(' '),
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
})

/* ------------------------------------------------------------------ */

function Shape({ el, editingField }: ViewProps & { el: ShapeEl }) {
  const { w, h, style } = el
  const d = shapePath(el.kind, w, h)
  const textColor = style.stroke === 'transparent' ? '#1e1e24' : style.stroke
  return (
    <>
      <path d={d} fill={style.fill === 'transparent' ? 'transparent' : style.fill} stroke="none" />
      {style.sketch ? (
        roughShape(el.kind, w, h, { seed: hashSeed(el.id), stroke: style.stroke, strokeWidth: style.strokeWidth, strokeStyle: style.strokeStyle }).map((p, i) => (
          <path key={i} d={p} fill="none" stroke={style.stroke} strokeWidth={style.strokeWidth} strokeLinecap="round" strokeDasharray={dashArray(style.strokeStyle, style.strokeWidth)?.join(' ')} />
        ))
      ) : (
        <path d={d} fill="none" {...strokeProps(style)} />
      )}
      {el.kind === 'cylinder' && !style.sketch && (
        <path d={`M0,${Math.min(h * 0.15, 20)} A${w / 2},${Math.min(h * 0.15, 20)} 0 0 0 ${w},${Math.min(h * 0.15, 20)}`} fill="none" {...strokeProps(style)} />
      )}
      <TextBlock text={el.text} x={0} y={el.kind === 'cylinder' ? Math.min(h * 0.15, 20) : 0} w={w} h={el.kind === 'cylinder' ? h - Math.min(h * 0.15, 20) : h} style={style} color={textColor} pad={el.kind === 'diamond' ? w * 0.18 : 10} editKey="text" hidden={editingField === 'text'} />
    </>
  )
}

function TextView({ el, editingField }: ViewProps & { el: TextEl }) {
  return <TextBlock text={el.text} x={0} y={0} w={el.w} h={el.h} wrapWidth={Infinity} style={{ ...el.style, textAlign: 'left' }} valign="top" pad={0} editKey="text" hidden={editingField === 'text'} />
}

function Sticky({ el, mode, editingField }: ViewProps & { el: StickyEl }) {
  const { w, h, style } = el
  // brand: real sticky palette, 4px corners, a soft shadow
  return (
    <g className={mode === 'live' && landing.has(el.id) ? 'land' : undefined}>
      <rect x={0} y={3} width={w} height={h} rx={4} fill="#000" opacity={0.04} />
      <rect x={0.5} y={1.5} width={w - 1} height={h} rx={4} fill="#000" opacity={0.05} />
      <rect x={0} y={0} width={w} height={h} rx={4} fill={style.fill} />
      {mode === 'live' && !el.text && editingField !== 'text' && (
        <text x={16} y={30} fontFamily={FONT_FAMILY[style.font]} fontSize={style.fontSize * fontScale(style.font)} fill="#000" opacity={0.25} style={{ pointerEvents: 'none' }}>
          Double-click to write…
        </text>
      )}
      <TextBlock text={el.text} x={0} y={0} w={w} h={h} style={{ ...style, stroke: '#1e1e24' }} color="#1e1e24" valign="top" pad={16} editKey="text" hidden={editingField === 'text'} />
    </g>
  )
}

function Freedraw({ el, mode }: ViewProps & { el: FreedrawEl }) {
  const d = freehandPath(el.points, el.style.strokeWidth, el.highlighter)
  const line = 'M' + el.points.map((p) => `${p[0]},${p[1]}`).join(' L')
  return (
    <>
      {mode === 'live' && <path d={line} fill="none" stroke="transparent" strokeWidth={16} strokeLinecap="round" />}
      <path d={d} fill={el.style.stroke} opacity={el.highlighter ? 0.45 : 1} style={el.highlighter ? { mixBlendMode: 'multiply' } : undefined} />
    </>
  )
}

function Connector({ el, els, mode, logic, editingField }: ViewProps & { el: ConnectorEl }) {
  const pts = resolveConnector(el, els)
  if (pts.length < 2) return null
  let { style } = el
  // logic wires light up when high
  const src = el.start ? els[el.start.id] : undefined
  if (src?.type === 'logic' && logic?.get(src.id)) style = { ...style, stroke: '#3B7A6E' }
  const d = connectorPath(pts, el.routing)
  const sw = style.strokeWidth
  const heads = [
    ...arrowhead(el.startHead, pts[0].x, pts[0].y, endAngle(pts, true), sw),
    ...arrowhead(el.endHead, pts[pts.length - 1].x, pts[pts.length - 1].y, endAngle(pts, false), sw),
  ]
  const mid = pointAlong(pts, 0.5)
  const sketch = style.sketch && el.routing !== 'elbow'
  const labelLines = el.text ? el.text.split('\n') : []
  const lh = lineHeight(style.font, style.fontSize)
  return (
    <>
      {mode === 'live' && <path d={d} fill="none" stroke="transparent" strokeWidth={18} />}
      {sketch ? (
        roughLine(pts.map((p) => [p.x, p.y]), el.routing === 'curve', { seed: hashSeed(el.id), stroke: style.stroke, strokeWidth: sw, strokeStyle: style.strokeStyle }).map((p, i) => (
          <path key={i} d={p} fill="none" stroke={style.stroke} strokeWidth={sw} strokeLinecap="round" strokeDasharray={dashArray(style.strokeStyle, sw)?.join(' ')} />
        ))
      ) : (
        <path d={d} fill="none" {...strokeProps(style)} />
      )}
      {heads.map((hd, i) => (
        <path key={'h' + i} d={hd.d} fill={hd.filled ? style.stroke : 'none'} stroke={style.stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {(labelLines.length > 0 || editingField === 'text') && (
        <g transform={`translate(${mid.x},${mid.y})`}>
          {labelLines.length > 0 && editingField !== 'text' && (
            <>
              <rect
                x={-Math.max(...labelLines.map((l) => l.length)) * style.fontSize * 0.32 - 6}
                y={(-labelLines.length * lh) / 2 - 2}
                width={Math.max(...labelLines.map((l) => l.length)) * style.fontSize * 0.64 + 12}
                height={labelLines.length * lh + 4}
                rx={6}
                fill="var(--label-bg, #ffffff)"
                className="conn-label-bg"
              />
              <TextBlock text={el.text} x={-2000} y={(-labelLines.length * lh) / 2} w={4000} h={labelLines.length * lh} style={{ ...style, textAlign: 'center' }} pad={0} />
            </>
          )}
          <rect data-edit="text" x={-40} y={-14} width={80} height={28} fill="transparent" />
        </g>
      )}
    </>
  )
}

function ImageView({ el }: ViewProps & { el: ImageEl }) {
  return <image href={el.src} x={0} y={0} width={el.w} height={el.h} preserveAspectRatio="none" className="board-image" />
}

function Frame({ el, mode, editingField }: ViewProps & { el: FrameEl }) {
  return (
    <>
      <rect x={0} y={0} width={el.w} height={el.h} rx={8} fill={el.style.fill} stroke={el.style.stroke} strokeWidth={1} strokeDasharray={mode === 'live' ? '6 4' : undefined} />
      {editingField !== 'title' && (
        <text x={4} y={-8} fontFamily={FONT_FAMILY.sans} fontSize={14} fill={MUTED} fontWeight={600}>
          {el.name}
        </text>
      )}
      <rect data-edit="title" x={0} y={-26} width={Math.max(80, el.name.length * 9)} height={24} fill="transparent" data-frame-title="1" />
    </>
  )
}

/* ---------------- widgets ---------------- */

const font = FONT_FAMILY.sans

function Pill({ x, y, label, action, w = 96 }: { x: number; y: number; label: string; action: string; w?: number }) {
  return (
    <g data-action={action} style={{ cursor: 'pointer' }} className="widget-btn">
      <rect x={x} y={y} width={w} height={26} rx={8} fill="#262A33" />
      <text x={x + w / 2} y={y + 13} dominantBaseline="central" textAnchor="middle" fill="#fff" fontFamily={font} fontSize={12} fontWeight={600} style={{ pointerEvents: 'none' }}>
        {label}
      </text>
    </g>
  )
}

function CardBg({ w, h, style }: { w: number; h: number; style: Style }) {
  return (
    <>
      <rect x={0} y={2} width={w} height={h} rx={12} fill="#000" opacity={0.035} />
      <rect x={0} y={0} width={w} height={h} rx={12} fill={style.fill === 'transparent' ? '#ffffff' : style.fill} stroke={style.stroke} strokeOpacity={0.16} strokeWidth={1} />
    </>
  )
}

function Todo({ el, mode, selected, editingField }: ViewProps & { el: TodoEl }) {
  const { w, h, style } = el
  const done = el.items.filter((i) => i.done).length
  const pct = el.items.length ? done / el.items.length : 0
  const pad = TODO.pad
  return (
    <>
      <CardBg w={w} h={h} style={style} />
      {editingField !== 'title' && (
        <text x={pad + 4} y={24} dominantBaseline="central" fontFamily={font} fontSize={17} fontWeight={700} fill={style.stroke}>
          {ellipsize(el.title, 'sans', 17, w - 90, 700)}
        </text>
      )}
      <rect data-edit="title" x={pad} y={8} width={w - 80} height={32} fill="transparent" />
      <text x={w - pad - 4} y={24} dominantBaseline="central" textAnchor="end" fontFamily={font} fontSize={13} fill={MUTED} fontWeight={600}>
        {done}/{el.items.length}
      </text>
      <rect x={pad + 4} y={40} width={w - pad * 2 - 8} height={4} rx={2} fill={MUTED} opacity={0.2} />
      <rect x={pad + 4} y={40} width={(w - pad * 2 - 8) * pct} height={4} rx={2} fill={pct === 1 ? '#3B7A6E' : ACCENT} />
      {el.items.map((it, i) => {
        const y = TODO.header + i * TODO.row
        return (
          <g key={it.id}>
            <g data-action={`todo-toggle:${it.id}`} style={{ cursor: 'pointer' }}>
              <rect x={pad} y={y + 4} width={26} height={24} fill="transparent" />
              <rect x={pad + 4} y={y + 8} width={16} height={16} rx={5} fill={it.done ? ACCENT : 'transparent'} stroke={it.done ? ACCENT : MUTED} strokeWidth={1.5} />
              {it.done && <path d={`M${pad + 8},${y + 16} l3,3 l6,-7`} fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
            </g>
            {editingField !== `item:${it.id}` && (
              <text x={pad + 30} y={y + 16} dominantBaseline="central" fontFamily={FONT_FAMILY[style.font]} fontSize={style.fontSize * fontScale(style.font)} fill={it.done ? MUTED : style.stroke} textDecoration={it.done ? 'line-through' : undefined} style={{ pointerEvents: 'none' }}>
                {ellipsize(it.text || ' ', style.font, style.fontSize, w - pad * 2 - 34)}
              </text>
            )}
            <rect data-edit={`item:${it.id}`} x={pad + 28} y={y + 2} width={w - pad * 2 - 30} height={28} fill="transparent" />
          </g>
        )
      })}
      {mode === 'live' && selected && <Pill x={0} y={h + 10} label="+ Add item" action="todo-add" />}
    </>
  )
}

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
function parseISO(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}
export function habitStreak(el: HabitEl, hi: number): number {
  // current streak: consecutive checked days ending at today (or last day shown, whichever is earlier)
  const start = parseISO(el.startDate)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  let last = Math.min(el.days - 1, Math.floor((today.getTime() - start.getTime()) / 86400000))
  if (last < 0) return 0
  if (!el.cells[`${hi}:${last}`]) last-- // today not done yet doesn't break the streak
  let n = 0
  for (let d = last; d >= 0 && el.cells[`${hi}:${d}`]; d--) n++
  return n
}

function Habit({ el, mode, selected, editingField }: ViewProps & { el: HabitEl }) {
  const { w, h, style } = el
  const start = parseISO(el.startDate)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const x0 = HABIT.pad + HABIT.label
  const total = el.habits.length * el.days
  const checked = Object.entries(el.cells).filter(([k, v]) => v && Number(k.split(':')[1]) < el.days && Number(k.split(':')[0]) < el.habits.length).length
  return (
    <>
      <CardBg w={w} h={h} style={style} />
      {editingField !== 'title' && (
        <text x={HABIT.pad + 4} y={24} dominantBaseline="central" fontFamily={font} fontSize={17} fontWeight={700} fill={style.stroke}>
          {el.title}
        </text>
      )}
      <rect data-edit="title" x={HABIT.pad} y={8} width={w - 140} height={32} fill="transparent" />
      <text x={w - HABIT.pad - 4} y={24} dominantBaseline="central" textAnchor="end" fontFamily={font} fontSize={13} fill={MUTED} fontWeight={600}>
        {total ? Math.round((checked / total) * 100) : 0}% done
      </text>
      {Array.from({ length: el.days }, (_, d) => {
        const date = new Date(start)
        date.setDate(start.getDate() + d)
        const isToday = date.getTime() === today.getTime()
        const cx = x0 + d * HABIT.day + HABIT.day / 2
        return (
          <g key={d}>
            {isToday && <rect x={cx - 13} y={HABIT.header - 2} width={26} height={HABIT.dayRow + el.habits.length * HABIT.row} rx={8} fill={ACCENT} opacity={0.1} />}
            <text x={cx} y={HABIT.header + 10} textAnchor="middle" dominantBaseline="central" fontFamily={font} fontSize={10} fill={MUTED} fontWeight={600}>
              {DOW[date.getDay()]}
            </text>
            <text x={cx} y={HABIT.header + 26} textAnchor="middle" dominantBaseline="central" fontFamily={font} fontSize={12} fill={isToday ? ACCENT : style.stroke} fontWeight={isToday ? 700 : 500}>
              {date.getDate()}
            </text>
          </g>
        )
      })}
      <text x={w - HABIT.pad - HABIT.streak / 2} y={HABIT.header + 18} textAnchor="middle" dominantBaseline="central" fontFamily={font} fontSize={11} fill={MUTED} fontWeight={600}>
        streak
      </text>
      {el.habits.map((name, hi) => {
        const y = HABIT.header + HABIT.dayRow + hi * HABIT.row
        const streak = habitStreak(el, hi)
        return (
          <g key={hi}>
            {hi > 0 && <line x1={HABIT.pad} x2={w - HABIT.pad} y1={y} y2={y} stroke={MUTED} strokeOpacity={0.15} />}
            {editingField !== `habit:${hi}` && (
              <text x={HABIT.pad + 4} y={y + HABIT.row / 2} dominantBaseline="central" fontFamily={FONT_FAMILY[style.font]} fontSize={style.fontSize * fontScale(style.font) * 0.93} fill={style.stroke} style={{ pointerEvents: 'none' }}>
                {ellipsize(name, style.font, style.fontSize * 0.93, HABIT.label - 12)}
              </text>
            )}
            <rect data-edit={`habit:${hi}`} x={HABIT.pad} y={y + 2} width={HABIT.label - 6} height={HABIT.row - 4} fill="transparent" />
            {Array.from({ length: el.days }, (_, d) => {
              const on = !!el.cells[`${hi}:${d}`]
              const cx = x0 + d * HABIT.day + HABIT.day / 2
              return (
                <g key={d} data-action={`habit-toggle:${hi}:${d}`} style={{ cursor: 'pointer' }}>
                  <rect x={cx - 11} y={y + HABIT.row / 2 - 11} width={22} height={22} rx={7} fill={on ? ACCENT : 'transparent'} stroke={on ? ACCENT : MUTED} strokeOpacity={on ? 1 : 0.35} strokeWidth={1.25} />
                  {on && <path d={`M${cx - 5},${y + HABIT.row / 2} l3.5,3.5 l6.5,-7`} fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
                </g>
              )
            })}
            <text x={w - HABIT.pad - HABIT.streak / 2} y={y + HABIT.row / 2} textAnchor="middle" dominantBaseline="central" fontFamily={font} fontSize={13} fontWeight={700} fill={streak ? '#8A6D1F' : MUTED}>
              {streak ? `${streak}` : '–'}
            </text>
          </g>
        )
      })}
      {mode === 'live' && selected && (
        <>
          <Pill x={0} y={h + 10} label="+ Habit" action="habit-add" w={84} />
          <Pill x={92} y={h + 10} label="+ 7 days" action="habit-week" w={84} />
          <Pill x={184} y={h + 10} label="Shift → today" action="habit-today" w={112} />
        </>
      )}
    </>
  )
}

function Table({ el, mode, selected, editingField }: ViewProps & { el: TableEl }) {
  const { w, h, style } = el
  const header = TABLE.header
  const mono = style.font
  return (
    <>
      <rect x={0} y={2} width={w} height={h} rx={8} fill="#000" opacity={0.035} />
      <rect x={0} y={0} width={w} height={h} rx={8} fill={style.fill === 'transparent' ? '#fff' : style.fill} stroke={style.stroke} strokeOpacity={0.25} />
      <path d={`M0,8 Q0,0 8,0 H${w - 8} Q${w},0 ${w},8 V${header} H0 Z`} fill={style.stroke === '#1e1e24' ? '#262A33' : style.stroke} />
      {editingField !== 'title' && (
        <text x={12} y={header / 2} dominantBaseline="central" fontFamily={FONT_FAMILY[mono]} fontSize={style.fontSize + 2} fontWeight={700} fill="#fff">
          {ellipsize(el.name, mono, style.fontSize + 2, w - 24, 700)}
        </text>
      )}
      <rect data-edit="title" x={0} y={0} width={w} height={header} fill="transparent" />
      {el.columns.map((c, i) => {
        const y = header + i * TABLE.row
        const badge = c.pk ? 'PK' : c.fk ? 'FK' : ''
        return (
          <g key={c.id}>
            {i > 0 && <line x1={0} x2={w} y1={y} y2={y} stroke={style.stroke} strokeOpacity={0.1} />}
            <g data-action={`col-key:${c.id}`} style={{ cursor: 'pointer' }}>
              <rect x={6} y={y + 5} width={26} height={18} rx={5} fill={badge ? (c.pk ? '#F5EFDC' : '#E9EDF7') : 'transparent'} stroke={badge ? 'none' : MUTED} strokeOpacity={0.3} strokeDasharray={badge ? undefined : '2 2'} />
              <text x={19} y={y + 14} textAnchor="middle" dominantBaseline="central" fontFamily={FONT_FAMILY.sans} fontSize={10} fontWeight={700} fill={c.pk ? '#8A6D1F' : '#4F6D8A'} style={{ pointerEvents: 'none' }}>
                {badge}
              </text>
            </g>
            {editingField !== `col:${c.id}:name` && (
              <text x={40} y={y + TABLE.row / 2} dominantBaseline="central" fontFamily={FONT_FAMILY[mono]} fontSize={style.fontSize} fontWeight={c.pk ? 700 : 400} fill={style.stroke} style={{ pointerEvents: 'none' }}>
                {ellipsize(c.name || ' ', mono, style.fontSize, w * 0.55 - 40)}
              </text>
            )}
            <rect data-edit={`col:${c.id}:name`} x={36} y={y + 2} width={w * 0.55 - 36} height={TABLE.row - 4} fill="transparent" />
            {editingField !== `col:${c.id}:dtype` && (
              <text x={w - 10} y={y + TABLE.row / 2} dominantBaseline="central" textAnchor="end" fontFamily={FONT_FAMILY[mono]} fontSize={style.fontSize - 1} fill={MUTED} style={{ pointerEvents: 'none' }}>
                {ellipsize(c.dtype || ' ', mono, style.fontSize - 1, w * 0.45 - 14)}
              </text>
            )}
            <rect data-edit={`col:${c.id}:dtype`} x={w * 0.55} y={y + 2} width={w * 0.45 - 4} height={TABLE.row - 4} fill="transparent" />
          </g>
        )
      })}
      {mode === 'live' && selected && <Pill x={0} y={h + 10} label="+ Column" action="col-add" />}
    </>
  )
}

function MindNode({ el, mode, selected, editingField }: ViewProps & { el: MindNodeEl }) {
  const { w, h, style } = el
  const root = !el.parentId
  return (
    <>
      <rect x={0} y={0} width={w} height={h} rx={Math.min(h / 2, 18)} fill={root ? style.fill : style.fill} stroke={style.stroke} strokeWidth={root ? 0 : 2} />
      <TextBlock text={el.text} x={0} y={0} w={w} h={h} style={{ ...style, textAlign: 'center' }} color={root ? '#ffffff' : '#1e1e24'} weight={root ? 700 : 500} pad={16} editKey="text" hidden={editingField === 'text'} />
      {mode === 'live' && selected && (
        <g data-action="mind-add" style={{ cursor: 'pointer' }} className="widget-btn">
          <circle cx={w + 16} cy={h / 2} r={11} fill="#262A33" />
          <path d={`M${w + 11},${h / 2} h10 M${w + 16},${h / 2 - 5} v10`} stroke="#fff" strokeWidth={2} strokeLinecap="round" />
        </g>
      )}
    </>
  )
}

function Logic({ el, logic, mode }: ViewProps & { el: LogicEl }) {
  const { w, h, style } = el
  const v = logic?.get(el.id) ?? false
  if (el.gate === 'IN' || el.gate === 'OUT') {
    const r = Math.min(w, h) / 2 - 2
    const on = el.gate === 'IN' ? !!el.value : v
    return (
      <>
        <g data-action={el.gate === 'IN' ? 'logic-toggle' : undefined} style={el.gate === 'IN' ? { cursor: 'pointer' } : undefined}>
          {el.gate === 'IN' ? (
            <rect x={w / 2 - r} y={h / 2 - r} width={r * 2} height={r * 2} rx={8} fill={on ? '#DCEBDF' : '#fff'} stroke={style.stroke} strokeWidth={2} />
          ) : (
            <circle cx={w / 2} cy={h / 2} r={r} fill={on ? '#F1D36B' : '#fff'} stroke={style.stroke} strokeWidth={2} />
          )}
          <text x={w / 2} y={h / 2} textAnchor="middle" dominantBaseline="central" fontFamily={FONT_FAMILY.mono} fontSize={16} fontWeight={700} fill={style.stroke} style={{ pointerEvents: 'none' }}>
            {on ? '1' : '0'}
          </text>
        </g>
        {el.label && (
          <text x={w / 2} y={-8} textAnchor="middle" fontFamily={FONT_FAMILY.mono} fontSize={12} fill={MUTED}>
            {el.label}
          </text>
        )}
        {mode === 'live' && <rect x={0} y={0} width={w} height={h} fill="transparent" style={{ pointerEvents: 'none' }} />}
      </>
    )
  }
  const g = gatePath(el.gate, w, h)
  return (
    <>
      <rect x={0} y={0} width={w} height={h} fill="transparent" />
      <path d={g.leads} stroke={style.stroke} strokeWidth={2} fill="none" strokeLinecap="round" />
      <path d={g.body} fill={style.fill} stroke={style.stroke} strokeWidth={2} strokeLinejoin="round" />
      {g.extra && <path d={g.extra} fill="none" stroke={style.stroke} strokeWidth={2} />}
      {g.bubble && <circle cx={g.bubble.cx} cy={g.bubble.cy} r={g.bubble.r} fill={style.fill} stroke={style.stroke} strokeWidth={2} />}
      <text x={w * 0.42} y={h / 2} textAnchor="middle" dominantBaseline="central" fontFamily={FONT_FAMILY.mono} fontSize={10} fontWeight={700} fill={MUTED} style={{ pointerEvents: 'none' }}>
        {el.gate}
      </text>
      <circle cx={w - 3} cy={h / 2} r={3} fill={v ? '#3B7A6E' : MUTED} />
    </>
  )
}

/* ------------------------------------------------------------------ */

function inner(p: ViewProps): ReactNode {
  const el = p.el
  switch (el.type) {
    case 'shape':
      return <Shape {...p} el={el} />
    case 'text':
      return <TextView {...p} el={el} />
    case 'sticky':
      return <Sticky {...p} el={el} />
    case 'freedraw':
      return <Freedraw {...p} el={el} />
    case 'connector':
      return <Connector {...p} el={el} />
    case 'image':
      return <ImageView {...p} el={el} />
    case 'frame':
      return <Frame {...p} el={el} />
    case 'todo':
      return <Todo {...p} el={el} />
    case 'habit':
      return <Habit {...p} el={el} />
    case 'table':
      return <Table {...p} el={el} />
    case 'mindnode':
      return <MindNode {...p} el={el} />
    case 'logic':
      return <Logic {...p} el={el} />
  }
}

export function transformOf(el: El) {
  if (el.type === 'connector') return undefined
  const rot = el.rotation ? ` rotate(${(el.rotation * 180) / Math.PI} ${el.w / 2} ${el.h / 2})` : ''
  return `translate(${el.x} ${el.y})${rot}`
}

/**
 * Connectors depend on the elements they're bound to, so they get the scene map;
 * everything else re-renders only when its own object changes.
 */
export const ElementView = memo(
  function ElementView(p: ViewProps) {
    const { el } = p
    return (
      <g data-el={p.mode === 'live' ? el.id : undefined} transform={transformOf(el)} opacity={el.style.opacity}>
        {inner(p)}
      </g>
    )
  },
  (a, b) =>
    a.el === b.el &&
    a.selected === b.selected &&
    a.editingField === b.editingField &&
    a.mode === b.mode &&
    (a.el.type !== 'connector' || a.els === b.els) &&
    (a.el.type !== 'logic' || a.logic === b.logic),
)

/** Curved links between mind-map nodes and their parents. */
export function MindLinks({ els, ids }: { els: Record<string, El>; ids: string[] }) {
  const out: ReactNode[] = []
  for (const id of ids) {
    const n = els[id]
    if (n?.type !== 'mindnode' || !n.parentId) continue
    const p = els[n.parentId]
    if (!p) continue
    const right = n.x + n.w / 2 >= p.x + p.w / 2
    const a = { x: right ? p.x + p.w : p.x, y: p.y + p.h / 2 }
    const b = { x: right ? n.x : n.x + n.w, y: n.y + n.h / 2 }
    const mx = (a.x + b.x) / 2
    out.push(<path key={id} d={`M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`} fill="none" stroke={n.style.stroke} strokeWidth={2.5} strokeLinecap="round" opacity={n.style.opacity} />)
  }
  return <g>{out}</g>
}
