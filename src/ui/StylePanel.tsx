import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  BringToFront,
  Copy,
  Group,
  Lock,
  LockOpen,
  SendToBack,
  Trash,
  Ungroup,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useBoard, type Tool } from '../model/store'
import type { Arrowhead, ConnectorEl, El, Routing, Style } from '../model/types'
import { FILL_COLORS, STICKY_COLORS, STROKE_COLORS, layoutWidget } from '../model/factory'
import { align, deleteSelection, distribute, duplicateSelection, groupSelection, reorder, toggleLock, ungroupSelection, layoutMindmap } from '../model/commands'

const DRAW_TOOLS: Tool[] = ['rect', 'rounded', 'ellipse', 'diamond', 'triangle', 'hexagon', 'parallelogram', 'cylinder', 'cloud', 'star', 'arrow', 'line', 'pen', 'highlighter', 'text']
const HEADS: Arrowhead[] = ['none', 'arrow', 'triangle', 'dot', 'bar', 'diamond', 'one', 'one-only', 'many', 'one-many', 'zero-one', 'zero-many']
const HEAD_LABEL: Record<Arrowhead, string> = {
  none: 'None',
  arrow: 'Arrow',
  triangle: 'Triangle',
  dot: 'Dot',
  bar: 'Bar',
  diamond: 'Diamond',
  one: 'ER: one',
  'one-only': 'ER: exactly one',
  many: 'ER: many',
  'one-many': 'ER: one or many',
  'zero-one': 'ER: zero or one',
  'zero-many': 'ER: zero or many',
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[10px] font-bold tracking-wider text-[var(--muted)] uppercase">{title}</div>
      {children}
    </div>
  )
}

function applyStyle(patch: Partial<Style>) {
  const st = useBoard.getState()
  st.setStyle(patch)
  const ids = st.selection
  if (!ids.length) return
  const mind = new Set<string>()
  st.mutate((d) => {
    for (const id of ids) {
      const el = d.elements[id]
      if (!el) continue
      el.style = { ...el.style, ...patch }
      layoutWidget(el)
      if (el.type === 'mindnode') mind.add(id)
    }
  })
  for (const id of mind) layoutMindmap(id)
}

function patchConnectors(fn: (c: ConnectorEl) => void) {
  const st = useBoard.getState()
  st.mutate((d) => {
    for (const id of st.selection) {
      const el = d.elements[id]
      if (el?.type === 'connector') fn(el)
    }
  })
}

const has = (els: El[], ...types: El['type'][]) => els.some((e) => types.includes(e.type))

export function StylePanel() {
  const selection = useBoard((s) => s.selection)
  const elements = useBoard((s) => s.elements)
  const tool = useBoard((s) => s.tool)
  const defaults = useBoard((s) => s.style)
  const editing = useBoard((s) => s.editing)
  const sel = selection.map((id) => elements[id]).filter(Boolean)
  if (!sel.length && !DRAW_TOOLS.includes(tool)) return null
  if (editing && sel[0]?.type !== 'text' && sel[0]?.type !== 'shape' && sel[0]?.type !== 'sticky') return null

  const style = sel[0]?.style ?? defaults
  const drawing = !sel.length
  const isShape = drawing ? ['rect', 'rounded', 'ellipse', 'diamond', 'triangle', 'hexagon', 'parallelogram', 'cylinder', 'cloud', 'star'].includes(tool) : has(sel, 'shape')
  const isLine = drawing ? tool === 'arrow' || tool === 'line' : has(sel, 'connector')
  const isPen = drawing ? tool === 'pen' || tool === 'highlighter' : has(sel, 'freedraw')
  const hasText = drawing ? tool === 'text' || isShape : has(sel, 'shape', 'text', 'sticky', 'connector', 'todo', 'habit', 'mindnode', 'table')
  const onlySticky = !drawing && sel.every((e) => e.type === 'sticky')
  const hasFill = isShape || has(sel, 'mindnode', 'logic', 'frame', 'todo', 'habit', 'table')
  const conn = sel.find((e): e is ConnectorEl => e.type === 'connector')
  const locked = sel.length > 0 && sel.every((e) => e.locked)

  return (
    <div data-ui className="panel pop absolute top-20 left-3 z-20 flex max-h-[calc(100%-7rem)] w-[232px] flex-col gap-4 overflow-y-auto rounded-2xl p-3.5">
      {!onlySticky && (
        <Section title="Stroke">
          <div className="flex flex-wrap gap-1.5">
            {STROKE_COLORS.map((c) => (
              <button key={c} className="swatch" data-active={style.stroke === c} style={{ background: c }} onClick={() => applyStyle({ stroke: c })} aria-label={`Stroke ${c}`} />
            ))}
            <label className="swatch relative cursor-pointer overflow-hidden" style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} title="Custom colour">
              <input type="color" className="absolute inset-0 opacity-0" value={style.stroke.startsWith('#') && style.stroke.length === 7 ? style.stroke : '#000000'} onChange={(e) => applyStyle({ stroke: e.target.value })} />
            </label>
          </div>
        </Section>
      )}
      {(hasFill || onlySticky) && (
        <Section title={onlySticky ? 'Note colour' : 'Fill'}>
          <div className="flex flex-wrap gap-1.5">
            {(onlySticky ? STICKY_COLORS : FILL_COLORS).map((c) => (
              <button key={c} className={`swatch ${c === 'transparent' ? 'swatch-transparent' : ''}`} data-active={style.fill === c} style={c === 'transparent' ? undefined : { background: c }} onClick={() => applyStyle({ fill: c })} aria-label={`Fill ${c}`} />
            ))}
            <label className="swatch relative cursor-pointer overflow-hidden" style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} title="Custom colour">
              <input type="color" className="absolute inset-0 opacity-0" value={style.fill.startsWith('#') && style.fill.length === 7 ? style.fill : '#ffffff'} onChange={(e) => applyStyle({ fill: e.target.value })} />
            </label>
          </div>
        </Section>
      )}
      {(isShape || isLine || isPen) && (
        <Section title="Stroke width">
          <div className="flex gap-1">
            {[1, 2, 4, 6].map((w) => (
              <button key={w} className="chip flex flex-1 items-center justify-center py-2" data-active={style.strokeWidth === w} onClick={() => applyStyle({ strokeWidth: w })} aria-label={`Width ${w}`}>
                <span className="block w-6 rounded-full bg-current" style={{ height: Math.max(1, w * 0.8) }} />
              </button>
            ))}
          </div>
        </Section>
      )}
      {(isShape || isLine) && (
        <>
          <Section title="Line style">
            <div className="flex gap-1">
              {(['solid', 'dashed', 'dotted'] as const).map((s) => (
                <button key={s} className="chip flex-1 capitalize" data-active={style.strokeStyle === s} onClick={() => applyStyle({ strokeStyle: s })}>
                  {s}
                </button>
              ))}
            </div>
          </Section>
          <Section title="Look">
            <div className="flex gap-1">
              <button className="chip flex-1" data-active={style.sketch} onClick={() => applyStyle({ sketch: true })}>
                ✏️ Sketchy
              </button>
              <button className="chip flex-1" data-active={!style.sketch} onClick={() => applyStyle({ sketch: false })}>
                📐 Clean
              </button>
            </div>
          </Section>
        </>
      )}
      {isLine && (
        <Section title="Connector">
          <div className="flex gap-1">
            {(['straight', 'elbow', 'curve'] as Routing[]).map((r) => (
              <button key={r} className="chip flex-1 capitalize" data-active={conn?.routing === r} onClick={() => patchConnectors((c) => {
                c.routing = r
                if (r !== 'curve' && c.points.length > 2) c.points = [c.points[0], c.points[c.points.length - 1]]
              })} disabled={!conn}>
                {r}
              </button>
            ))}
          </div>
          {conn && (
            <div className="flex gap-1.5">
              <select className="chip flex-1 bg-transparent" value={conn.startHead} onChange={(e) => patchConnectors((c) => (c.startHead = e.target.value as Arrowhead))} aria-label="Start head">
                {HEADS.map((h) => (
                  <option key={h} value={h}>
                    ⟵ {HEAD_LABEL[h]}
                  </option>
                ))}
              </select>
              <select className="chip flex-1 bg-transparent" value={conn.endHead} onChange={(e) => patchConnectors((c) => (c.endHead = e.target.value as Arrowhead))} aria-label="End head">
                {HEADS.map((h) => (
                  <option key={h} value={h}>
                    {HEAD_LABEL[h]} ⟶
                  </option>
                ))}
              </select>
            </div>
          )}
        </Section>
      )}
      {hasText && (
        <Section title="Text">
          <div className="flex gap-1">
            {(['hand', 'sans', 'mono'] as const).map((f) => (
              <button key={f} className="chip flex-1" data-active={style.font === f} onClick={() => applyStyle({ font: f })} style={{ fontFamily: f === 'hand' ? 'Caveat' : f === 'mono' ? 'JetBrains Mono' : undefined, fontSize: f === 'hand' ? 16 : 12 }}>
                {f === 'hand' ? 'Hand' : f === 'sans' ? 'Sans' : 'Mono'}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {[
              ['S', 14],
              ['M', 20],
              ['L', 28],
              ['XL', 40],
            ].map(([l, s]) => (
              <button key={l} className="chip flex-1" data-active={style.fontSize === s} onClick={() => applyStyle({ fontSize: s as number })}>
                {l}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} className="chip flex-1 capitalize" data-active={style.textAlign === a} onClick={() => applyStyle({ textAlign: a })}>
                {a}
              </button>
            ))}
          </div>
        </Section>
      )}
      <Section title={`Opacity · ${Math.round(style.opacity * 100)}%`}>
        <input type="range" min={10} max={100} step={5} value={Math.round(style.opacity * 100)} onChange={(e) => applyStyle({ opacity: Number(e.target.value) / 100 })} />
      </Section>
      {sel.length > 0 && (
        <>
          <Section title="Arrange">
            <div className="flex gap-1">
              <IconBtn label="Send to back" onClick={() => reorder('back')}>
                <SendToBack size={16} />
              </IconBtn>
              <IconBtn label="Bring to front" onClick={() => reorder('front')}>
                <BringToFront size={16} />
              </IconBtn>
              <IconBtn label="Duplicate (⌘D)" onClick={() => duplicateSelection()}>
                <Copy size={16} />
              </IconBtn>
              <IconBtn label={locked ? 'Unlock' : 'Lock'} onClick={toggleLock}>
                {locked ? <LockOpen size={16} /> : <Lock size={16} />}
              </IconBtn>
              <IconBtn label="Delete" onClick={deleteSelection}>
                <Trash size={16} />
              </IconBtn>
            </div>
            {sel.length > 1 && (
              <div className="flex gap-1">
                <IconBtn label="Group (⌘G)" onClick={groupSelection}>
                  <Group size={16} />
                </IconBtn>
                <IconBtn label="Ungroup (⇧⌘G)" onClick={ungroupSelection}>
                  <Ungroup size={16} />
                </IconBtn>
              </div>
            )}
          </Section>
          {sel.length > 1 && (
            <Section title="Align">
              <div className="grid grid-cols-4 gap-1">
                <IconBtn label="Align left" onClick={() => align('left')}>
                  <AlignStartVertical size={16} />
                </IconBtn>
                <IconBtn label="Align centre" onClick={() => align('hcenter')}>
                  <AlignCenterVertical size={16} />
                </IconBtn>
                <IconBtn label="Align right" onClick={() => align('right')}>
                  <AlignEndVertical size={16} />
                </IconBtn>
                <IconBtn label="Distribute horizontally" onClick={() => distribute('h')}>
                  <AlignHorizontalDistributeCenter size={16} />
                </IconBtn>
                <IconBtn label="Align top" onClick={() => align('top')}>
                  <AlignStartHorizontal size={16} />
                </IconBtn>
                <IconBtn label="Align middle" onClick={() => align('vcenter')}>
                  <AlignCenterHorizontal size={16} />
                </IconBtn>
                <IconBtn label="Align bottom" onClick={() => align('bottom')}>
                  <AlignEndHorizontal size={16} />
                </IconBtn>
                <IconBtn label="Distribute vertically" onClick={() => distribute('v')}>
                  <AlignVerticalDistributeCenter size={16} />
                </IconBtn>
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  )
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button className="tool-btn h-8 w-8" title={label} aria-label={label} onClick={onClick}>
      {children}
    </button>
  )
}
