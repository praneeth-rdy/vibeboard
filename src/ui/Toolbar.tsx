import type { ComponentType } from 'react'
import {
  ArrowUpRight,
  CalendarCheck,
  Cloud,
  Cpu,
  Database,
  Diamond,
  Eraser,
  Frame,
  Hand,
  Hexagon,
  Highlighter,
  Image as ImageIcon,
  ListTodo,
  Lock,
  LockOpen,
  Minus,
  MousePointer2,
  Network,
  Pencil,
  RectangleHorizontal,
  Shapes,
  LayoutGrid,
  Square,
  Star,
  StickyNote,
  Table,
  Triangle,
  Type,
  WandSparkles,
  Circle,
} from 'lucide-react'
import { useBoard, type Tool } from '../model/store'
import { Popover, Tip } from './Popover'
import { STICKY_COLORS } from '../model/factory'
import type { Gate } from '../model/types'
import { importIntoBoard } from '../app/importing'

type Icon = ComponentType<{ size?: number; strokeWidth?: number }>

const Parallelogram: Icon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
    <path d="M7 5h14l-4 14H3z" />
  </svg>
)

const MAIN: { tool: Tool; icon: Icon; label: string; key?: string }[] = [
  { tool: 'select', icon: MousePointer2, label: 'Select', key: 'V' },
  { tool: 'hand', icon: Hand, label: 'Hand (hold Space)', key: 'H' },
]
const SHAPES: { tool: Tool; icon: Icon; label: string; key?: string }[] = [
  { tool: 'rect', icon: Square, label: 'Rectangle', key: 'R' },
  { tool: 'ellipse', icon: Circle, label: 'Ellipse', key: 'O' },
  { tool: 'diamond', icon: Diamond, label: 'Diamond', key: 'D' },
]
const MORE_SHAPES: { tool: Tool; icon: Icon; label: string }[] = [
  { tool: 'rounded', icon: RectangleHorizontal, label: 'Rounded' },
  { tool: 'triangle', icon: Triangle, label: 'Triangle' },
  { tool: 'hexagon', icon: Hexagon, label: 'Hexagon' },
  { tool: 'parallelogram', icon: Parallelogram, label: 'Input / Output' },
  { tool: 'cylinder', icon: Database, label: 'Database' },
  { tool: 'cloud', icon: Cloud, label: 'Cloud' },
  { tool: 'star', icon: Star, label: 'Star' },
]
const LINES: { tool: Tool; icon: Icon; label: string; key?: string }[] = [
  { tool: 'arrow', icon: ArrowUpRight, label: 'Arrow / connector', key: 'A' },
  { tool: 'line', icon: Minus, label: 'Line', key: 'L' },
]
const DRAW: { tool: Tool; icon: Icon; label: string; key: string }[] = [
  { tool: 'pen', icon: Pencil, label: 'Pen', key: 'P' },
  { tool: 'highlighter', icon: Highlighter, label: 'Highlighter', key: 'Y' },
  { tool: 'laser', icon: WandSparkles, label: 'Laser pointer', key: 'K' },
]
const WIDGETS: { tool: Tool; icon: Icon; label: string; desc: string; key?: string }[] = [
  { tool: 'todo', icon: ListTodo, label: 'To-do list', desc: 'Checklist with progress', key: 'N' },
  { tool: 'habit', icon: CalendarCheck, label: 'Habit tracker', desc: 'Habits × days matrix with streaks' },
  { tool: 'table', icon: Table, label: 'Schema table', desc: 'ER / database table', key: 'B' },
  { tool: 'mindmap', icon: Network, label: 'Mind map', desc: 'Tab = child, Enter = sibling', key: 'M' },
  { tool: 'logic', icon: Cpu, label: 'Logic gate', desc: 'Live-simulated circuits', key: 'G' },
  { tool: 'frame', icon: Frame, label: 'Frame', desc: 'Group areas · PDF pages', key: 'F' },
]
const GATES: Gate[] = ['IN', 'OUT', 'AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR']

function ToolButton({ tool, icon: I, label, k }: { tool: Tool; icon: Icon; label: string; k?: string }) {
  const active = useBoard((s) => s.tool === tool)
  const setTool = useBoard((s) => s.setTool)
  return (
    <Tip side="right" label={k ? `${label} — ${k}` : label}>
      <button className="tool-btn" data-active={active} onClick={() => setTool(tool)} aria-label={label}>
        <I size={18} strokeWidth={2} />
        {k && <span className="tool-key">{k}</span>}
      </button>
    </Tip>
  )
}

const Sep = () => <div className="my-1 h-px w-6 bg-[var(--border)]" />

export function Toolbar() {
  const tool = useBoard((s) => s.tool)
  const setTool = useBoard((s) => s.setTool)
  const locked = useBoard((s) => s.toolLocked)
  const gate = useBoard((s) => s.logicGate)
  const stickyColor = useBoard((s) => s.stickyColor)
  const moreActive = MORE_SHAPES.some((s) => s.tool === tool)
  const widgetActive = WIDGETS.some((w) => w.tool === tool)
  const MoreIcon = MORE_SHAPES.find((s) => s.tool === tool)?.icon ?? Shapes
  const WidgetIcon = WIDGETS.find((s) => s.tool === tool)?.icon ?? LayoutGrid
  const drawActive = DRAW.some((d) => d.tool === tool)
  const lastDraw = useBoard((s) => s.lastDraw)
  const DrawIcon = DRAW.find((d) => d.tool === (drawActive ? tool : lastDraw))?.icon ?? Pencil

  const pickImage = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.multiple = true
    input.onchange = async () => {
      for (const f of input.files ?? []) await importIntoBoard(f)
    }
    input.click()
  }

  return (
    <div data-ui className="panel absolute top-1/2 left-3 z-30 flex -translate-y-1/2 flex-col items-center gap-0.5 rounded-xl p-1">
      <Tip side="right" label={locked ? 'Tool lock on: keep tool after drawing' : 'Keep tool active after drawing'}>
        <button className="tool-btn" data-active={locked} onClick={() => useBoard.setState({ toolLocked: !locked })} aria-label="Toggle tool lock">
          {locked ? <Lock size={16} /> : <LockOpen size={16} />}
        </button>
      </Tip>
      <Sep />
      {MAIN.map((t) => (
        <ToolButton key={t.tool} tool={t.tool} icon={t.icon} label={t.label} k={t.key} />
      ))}
      <Sep />
      {SHAPES.map((t) => (
        <ToolButton key={t.tool} tool={t.tool} icon={t.icon} label={t.label} k={t.key} />
      ))}
      <Popover
        side="right"
        trigger={(_, toggle) => (
          <Tip side="right" label="More shapes">
            <button className="tool-btn" data-active={moreActive} onClick={toggle} aria-label="More shapes">
              <MoreIcon size={18} />
            </button>
          </Tip>
        )}
      >
        {(close) => (
          <div className="grid grid-cols-4 gap-1">
            {MORE_SHAPES.map((s) => (
              <Tip key={s.tool} label={s.label}>
                <button
                  className="tool-btn"
                  data-active={tool === s.tool}
                  onClick={() => {
                    setTool(s.tool)
                    close()
                  }}
                >
                  <s.icon size={18} />
                </button>
              </Tip>
            ))}
          </div>
        )}
      </Popover>
      <Sep />
      {LINES.map((t) => (
        <ToolButton key={t.tool} tool={t.tool} icon={t.icon} label={t.label} k={t.key} />
      ))}
      <Sep />
      <Popover
        side="right"
        trigger={(_, toggle) => (
          <Tip side="right" label="Draw: pen, highlighter, laser">
            <button
              className="tool-btn"
              data-active={drawActive}
              onClick={() => {
                if (!drawActive) setTool(lastDraw)
                toggle()
              }}
              aria-label="Draw tools"
            >
              <DrawIcon size={18} />
            </button>
          </Tip>
        )}
      >
        {(close) => (
          <div className="flex flex-col">
            {DRAW.map((d) => (
              <button
                key={d.tool}
                className="menu-item"
                onClick={() => {
                  setTool(d.tool)
                  close()
                }}
              >
                <d.icon size={16} /> {d.label}
                <span className="kbd">{d.key}</span>
              </button>
            ))}
          </div>
        )}
      </Popover>
      <ToolButton tool="eraser" icon={Eraser} label="Eraser" k="E" />
      <ToolButton tool="text" icon={Type} label="Text" k="T" />
      <Sep />
      <Popover
        side="right"
        align="end"
        trigger={(_, toggle) => (
          <Tip side="right" label="Sticky note — S">
            <button
              className="tool-btn"
              data-active={tool === 'sticky'}
              onClick={() => {
                setTool('sticky')
                toggle()
              }}
              aria-label="Sticky note"
            >
              <StickyNote size={18} />
              <span className="absolute right-1.5 bottom-1.5 h-2 w-2 rounded-full border border-black/15" style={{ background: stickyColor }} />
            </button>
          </Tip>
        )}
      >
        {(close) => (
          <div className="flex gap-1.5 p-1">
            {STICKY_COLORS.map((c) => (
              <button
                key={c}
                className="swatch"
                data-active={stickyColor === c}
                style={{ background: c }}
                onClick={() => {
                  useBoard.setState({ stickyColor: c, tool: 'sticky' })
                  close()
                }}
                aria-label={`Sticky colour ${c}`}
              />
            ))}
          </div>
        )}
      </Popover>
      <Popover
        side="right"
        align="end"
        className="w-72"
        trigger={(_, toggle) => (
          <Tip side="right" label="Widgets: todo, habits, schema, mind map, logic, frame">
            <button className="tool-btn" data-active={widgetActive} onClick={toggle} aria-label="Widgets">
              <WidgetIcon size={18} />
            </button>
          </Tip>
        )}
      >
        {(close) => (
          <div className="flex flex-col">
            {WIDGETS.map((w) => (
              <button
                key={w.tool}
                className="menu-item"
                onClick={() => {
                  setTool(w.tool)
                  if (w.tool !== 'logic') close()
                }}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text)]">
                  <w.icon size={17} />
                </span>
                <span className="flex flex-col">
                  <span className="font-medium">{w.label}</span>
                  <span className="text-[11px] text-[var(--muted)]">{w.desc}</span>
                </span>
                {w.key && <span className="kbd">{w.key}</span>}
              </button>
            ))}
            {/* always visible so a gate can be picked in one step */}
            <div className="mt-1 border-t border-[var(--border)] px-1 pt-2">
              <div className="field-label mb-1.5">Logic gates</div>
              <div className="flex flex-wrap gap-1">
                {GATES.map((g) => (
                  <button
                    key={g}
                    className="chip font-mono"
                    data-active={tool === 'logic' && gate === g}
                    onClick={() => {
                      useBoard.setState({ logicGate: g, tool: 'logic' })
                      close()
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Popover>
      <Tip side="right" label="Insert image">
        <button className="tool-btn" onClick={pickImage} aria-label="Insert image">
          <ImageIcon size={18} />
        </button>
      </Tip>
    </div>
  )
}
