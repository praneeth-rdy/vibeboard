import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useUi, setDark } from '../canvas/ui'
import { getState, useBoard } from '../model/store'
import { toDoc, docToXml } from '../io/format'
import { download, renderPdf, renderPng, renderSvg, safeName } from '../io/export/render'
import { toast } from './Toast'
import { importIntoBoard, importTextIntoBoard } from '../app/importing'
import { TEMPLATES } from '../templates'
import { placeElements, zoomToFit, zoomToSelection, selectAll, duplicateSelection, groupSelection, ungroupSelection, toggleLock, deleteSelection } from '../model/commands'
import { TOOL_KEYS } from '../app/shortcuts'
import { navigate } from '../app/App'
import { createBoard } from '../persistence/db'

export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <div data-ui className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`pop panel w-full ${wide ? 'max-w-3xl' : 'max-w-md'} max-h-[85vh] overflow-y-auto rounded-3xl bg-[var(--panel-solid)] p-5`} role="dialog" aria-label={title}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="tool-btn h-8 w-8" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

const close = () => useUi.getState().set({ panel: null })

/* ---------------- export ---------------- */

type Fmt = 'png' | 'svg' | 'pdf' | 'json' | 'xml'

function ExportDialog() {
  const selection = useBoard((s) => s.selection)
  const hasFrames = useBoard((s) => s.order.some((id) => s.elements[id]?.type === 'frame'))
  const [fmt, setFmt] = useState<Fmt>('png')
  const [onlySel, setOnlySel] = useState(selection.length > 0)
  const [bg, setBg] = useState(true)
  const [dark, setDarkExp] = useState(false)
  const [scale, setScale] = useState(2)
  const [perFrame, setPerFrame] = useState(false)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)

  const opts = () => {
    const s = getState()
    const ids = onlySel && s.selection.length ? s.selection : undefined
    return { ids, background: bg ? (dark ? '#121218' : '#ffffff') : null, dark }
  }

  useEffect(() => {
    let alive = true
    let url: string | null = null
    const s = getState()
    if (!s.order.length) return
    renderSvg({ elements: s.elements, order: s.order }, { ...opts(), fonts: true, padding: 24 })
      .then(({ svg }) => {
        if (!alive) return
        url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        setPreview(url)
      })
      .catch(() => {})
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [onlySel, bg, dark])

  const run = async () => {
    const s = getState()
    if (!s.order.length) return toast('The board is empty', 'error')
    const scene = { elements: s.elements, order: s.order }
    const base = safeName(s.name)
    setBusy(true)
    try {
      const o = opts()
      if (fmt === 'json') {
        download(new Blob([JSON.stringify(toDoc(s.name, scene, s.settings, o.ids), null, 2)], { type: 'application/json' }), `${base}.vibeboard.json`)
      } else if (fmt === 'xml') {
        download(new Blob([docToXml(toDoc(s.name, scene, s.settings, o.ids))], { type: 'application/xml' }), `${base}.vibeboard.xml`)
      } else if (fmt === 'svg') {
        const { svg } = await renderSvg(scene, o)
        download(new Blob([svg], { type: 'image/svg+xml' }), `${base}.svg`)
      } else if (fmt === 'png') {
        download(await renderPng(scene, { ...o, scale }), `${base}.png`)
      } else {
        download(await renderPdf(scene, { ...o, scale, perFrame: perFrame && hasFrames, background: o.background ?? '#ffffff' }), `${base}.pdf`)
      }
      toast('Exported ✨', 'success')
      close()
    } catch (e) {
      toast(`Export failed: ${(e as Error).message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  const FORMATS: [Fmt, string, string][] = [
    ['png', 'PNG', 'Image'],
    ['svg', 'SVG', 'Vector'],
    ['pdf', 'PDF', 'Document'],
    ['json', 'JSON', 'Re-importable'],
    ['xml', 'XML', 'Re-importable'],
  ]
  const isImage = fmt === 'png' || fmt === 'svg' || fmt === 'pdf'

  return (
    <Modal title="Export" onClose={close}>
      <div className="mb-4 flex h-40 items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-[repeating-conic-gradient(#8881_0_25%,transparent_0_50%)] bg-[length:16px_16px]">
        {preview ? <img src={preview} alt="Export preview" className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-[var(--muted)]">Nothing to export yet</span>}
      </div>
      <div className="mb-4 grid grid-cols-5 gap-1.5">
        {FORMATS.map(([f, l, d]) => (
          <button key={f} className="chip flex flex-col items-center gap-0.5 py-2" data-active={fmt === f} onClick={() => setFmt(f)}>
            <span className="text-sm font-bold">{l}</span>
            <span className="text-[10px] font-medium opacity-70">{d}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2.5 text-sm">
        <Toggle label="Only selected elements" checked={onlySel} onChange={setOnlySel} disabled={!selection.length} />
        {isImage && <Toggle label="Background" checked={bg} onChange={setBg} disabled={fmt === 'pdf'} />}
        {isImage && <Toggle label="Dark theme" checked={dark} onChange={setDarkExp} />}
        {fmt === 'pdf' && <Toggle label="One page per frame" checked={perFrame} onChange={setPerFrame} disabled={!hasFrames} />}
        {(fmt === 'png' || fmt === 'pdf') && (
          <div className="flex items-center justify-between">
            <span>Resolution</span>
            <div className="flex gap-1">
              {[1, 2, 3, 4].map((s) => (
                <button key={s} className="chip" data-active={scale === s} onClick={() => setScale(s)}>
                  {s}×
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <button className="mt-5 h-11 w-full rounded-2xl bg-gradient-to-r from-[#7C5CFF] to-[#FF4FD8] font-semibold text-white disabled:opacity-60" onClick={run} disabled={busy}>
        {busy ? 'Exporting…' : `Download ${fmt.toUpperCase()}`}
      </button>
    </Modal>
  )
}

function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between ${disabled ? 'pointer-events-none opacity-40' : ''}`}>
      <span>{label}</span>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 rounded-full transition-colors ${checked ? 'bg-[#7C5CFF]' : 'bg-[var(--border)]'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </label>
  )
}

/* ---------------- import ---------------- */

export const IMPORT_ACCEPT = '.json,.vibeboard,.excalidraw,.xml,.drawio,.svg,.png,.jpg,.jpeg,.gif,.webp,.mmd,.mermaid,.md,.txt'

function ImportDialog() {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const handle = async (files: FileList | null) => {
    if (!files?.length) return
    close()
    for (const f of files) await importIntoBoard(f)
  }
  return (
    <Modal title="Import" onClose={close}>
      <div
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${over ? 'border-[#7C5CFF] bg-[var(--hover)]' : 'border-[var(--border)]'}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          handle(e.dataTransfer.files)
        }}
      >
        <div className="text-3xl">📥</div>
        <div className="font-semibold">Drop a file or click to browse</div>
        <div className="text-xs text-[var(--muted)]">vibeboard JSON / XML · Excalidraw · draw.io / diagrams.net · Mermaid · SVG · PNG / JPG</div>
        <input ref={input} type="file" multiple accept={IMPORT_ACCEPT} className="hidden" onChange={(e) => handle(e.target.files)} />
      </div>
      <button className="chip mt-3 w-full py-2.5 text-sm" onClick={() => useUi.getState().set({ panel: 'mermaid' })}>
        🧜 Paste Mermaid code instead
      </button>
      <p className="mt-3 text-xs text-[var(--muted)]">Tip: you can also paste (⌘V) Excalidraw shapes, Mermaid text or images straight onto the canvas, or drop files on it.</p>
    </Modal>
  )
}

const MERMAID_SAMPLE = `flowchart LR
  A[Idea 💡] --> B{Worth it?}
  B -->|yes| C[Prototype]
  B -->|no| D[Park it]
  C --> E((Ship 🚀))`

function MermaidDialog() {
  const [text, setText] = useState(MERMAID_SAMPLE)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    const ok = await importTextIntoBoard(text)
    setBusy(false)
    if (ok) close()
    else toast('That does not look like Mermaid', 'error')
  }
  return (
    <Modal title="Import Mermaid" onClose={close} wide>
      <p className="mb-3 text-sm text-[var(--muted)]">
        Flowcharts, sequence, class, ER and state diagrams, Gantt, quadrant charts and timelines become editable shapes, and mind maps become editable mind-map nodes. Other diagram types come in as an image.
      </p>
      <textarea
        className="h-64 w-full rounded-2xl border border-[var(--border)] bg-transparent p-3 font-mono text-sm outline-none focus:border-[#7C5CFF]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        autoFocus
      />
      <button className="mt-3 h-11 w-full rounded-2xl bg-gradient-to-r from-[#7C5CFF] to-[#FF4FD8] font-semibold text-white disabled:opacity-60" onClick={run} disabled={busy}>
        {busy ? 'Converting…' : 'Insert diagram'}
      </button>
    </Modal>
  )
}

/* ---------------- templates ---------------- */

export function TemplateGrid({ onPick }: { onPick: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {TEMPLATES.map((t) => (
        <button key={t.id} className="flex flex-col items-start gap-1 rounded-2xl border border-[var(--border)] p-3 text-left transition-colors hover:border-[#7C5CFF] hover:bg-[var(--hover)]" onClick={() => onPick(t.id)}>
          <span className="text-2xl">{t.emoji}</span>
          <span className="text-sm font-semibold">{t.name}</span>
          <span className="text-xs text-[var(--muted)]">{t.description}</span>
        </button>
      ))}
    </div>
  )
}

export function insertTemplate(id: string) {
  const t = TEMPLATES.find((x) => x.id === id)
  if (!t) return
  const els = t.build()
  if (!els.length) return
  placeElements(els)
  getState().addElements(els)
  zoomToSelection()
}

function TemplatesDialog() {
  return (
    <Modal title="Insert a template" onClose={close} wide>
      <TemplateGrid
        onPick={(id) => {
          close()
          insertTemplate(id)
        }}
      />
    </Modal>
  )
}

/* ---------------- shortcuts ---------------- */

const SHORTCUTS: [string, string][] = [
  ['Pan', 'Space + drag · scroll · middle mouse'],
  ['Zoom', '⌘/Ctrl + scroll · pinch · ⌘+ / ⌘−'],
  ['Zoom to fit / selection', '⇧1 / ⇧2'],
  ['Undo / redo', '⌘Z / ⇧⌘Z'],
  ['Duplicate', '⌘D or Alt + drag'],
  ['Copy / cut / paste', '⌘C / ⌘X / ⌘V'],
  ['Select all', '⌘A'],
  ['Group / ungroup', '⌘G / ⇧⌘G'],
  ['Lock / unlock', '⇧⌘L'],
  ['Bring forward / to front', '⌘] / ⇧⌘]'],
  ['Send backward / to back', '⌘[ / ⇧⌘['],
  ['Nudge', 'Arrow keys (Shift = 10px)'],
  ['Edit text', 'Enter or double-click'],
  ['Mind map: child / sibling', 'Tab / Enter'],
  ['Constrain (square, 15° angles)', 'Hold Shift'],
  ['Disable snapping', 'Hold ⌘/Ctrl while moving'],
  ['Command palette', '⌘K'],
  ['Export / import', '⇧⌘E / ⌘O'],
]

function ShortcutsDialog() {
  const toolNames: Record<string, string> = {
    select: 'Select', hand: 'Hand', rect: 'Rectangle', ellipse: 'Ellipse', diamond: 'Diamond', arrow: 'Arrow', line: 'Line', pen: 'Pen', text: 'Text', sticky: 'Sticky note', eraser: 'Eraser', laser: 'Laser', frame: 'Frame', mindmap: 'Mind map', todo: 'To-do', table: 'Schema table', logic: 'Logic gate', highlighter: 'Highlighter',
  }
  return (
    <Modal title="Keyboard shortcuts" onClose={close} wide>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 text-sm">
          <div className="text-[10px] font-bold tracking-wider text-[var(--muted)] uppercase">Tools</div>
          {Object.entries(TOOL_KEYS)
            .filter(([k]) => k !== '1')
            .map(([k, t]) => (
              <div key={k} className="flex items-center justify-between">
                <span>{toolNames[t] ?? t}</span>
                <span className="kbd">{k.toUpperCase()}</span>
              </div>
            ))}
        </div>
        <div className="flex flex-col gap-1.5 text-sm">
          <div className="text-[10px] font-bold tracking-wider text-[var(--muted)] uppercase">Actions</div>
          {SHORTCUTS.map(([a, k]) => (
            <div key={a} className="flex items-center justify-between gap-3">
              <span>{a}</span>
              <span className="kbd whitespace-nowrap">{k}</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

/* ---------------- command palette ---------------- */

interface Cmd {
  label: string
  hint?: string
  run: () => void
}

function CommandPalette() {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const cmds: Cmd[] = useMemo(() => {
    const ui = useUi.getState()
    const st = getState()
    const tools: Cmd[] = Object.entries(TOOL_KEYS)
      .filter(([k]) => k !== '1')
      .map(([k, t]) => ({ label: `Tool: ${t}`, hint: k.toUpperCase(), run: () => st.setTool(t) }))
    return [
      { label: 'Export…', hint: '⇧⌘E', run: () => ui.set({ panel: 'export' }) },
      { label: 'Import file…', hint: '⌘O', run: () => ui.set({ panel: 'import' }) },
      { label: 'Import Mermaid…', run: () => ui.set({ panel: 'mermaid' }) },
      { label: 'Insert template…', run: () => ui.set({ panel: 'templates' }) },
      ...TEMPLATES.filter((t) => t.id !== 'blank').map((t) => ({ label: `Template: ${t.name}`, run: () => insertTemplate(t.id) })),
      { label: 'Zoom to fit', hint: '⇧1', run: zoomToFit },
      { label: 'Zoom to selection', hint: '⇧2', run: zoomToSelection },
      { label: 'Select all', hint: '⌘A', run: selectAll },
      { label: 'Duplicate selection', hint: '⌘D', run: () => duplicateSelection() },
      { label: 'Group selection', hint: '⌘G', run: groupSelection },
      { label: 'Ungroup selection', hint: '⇧⌘G', run: ungroupSelection },
      { label: 'Lock / unlock selection', hint: '⇧⌘L', run: toggleLock },
      { label: 'Delete selection', hint: '⌫', run: deleteSelection },
      { label: 'Undo', hint: '⌘Z', run: st.undo },
      { label: 'Redo', hint: '⇧⌘Z', run: st.redo },
      { label: 'Toggle dark mode', run: () => setDark(!useUi.getState().dark) },
      { label: 'Grid: dots', run: () => st.setSettings({ grid: 'dots' }) },
      { label: 'Grid: lines', run: () => st.setSettings({ grid: 'lines' }) },
      { label: 'Grid: none', run: () => st.setSettings({ grid: 'none' }) },
      { label: 'Toggle snap to grid', run: () => st.setSettings({ snap: !getState().settings.snap }) },
      { label: 'Keyboard shortcuts', hint: '?', run: () => ui.set({ panel: 'shortcuts' }) },
      { label: 'New board', run: async () => navigate(`#/b/${await createBoard()}`) },
      { label: 'All boards', run: () => navigate('#/') },
      ...tools,
    ]
  }, [])
  const list = cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()))
  const exec = (c?: Cmd) => {
    if (!c) return
    useUi.getState().set({ panel: null })
    c.run()
  }
  return (
    <div data-ui className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 pt-[15vh]" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="pop panel w-full max-w-lg overflow-hidden rounded-3xl bg-[var(--panel-solid)]">
        <input
          autoFocus
          className="w-full border-b border-[var(--border)] bg-transparent px-5 py-4 text-base outline-none"
          placeholder="Type a command…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setI(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setI((n) => Math.min(n + 1, list.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setI((n) => Math.max(n - 1, 0))
            } else if (e.key === 'Enter') exec(list[i])
            else if (e.key === 'Escape') close()
          }}
        />
        <div className="max-h-80 overflow-y-auto p-2">
          {list.map((c, n) => (
            <button key={c.label} className="menu-item" style={n === i ? { background: 'var(--hover)' } : undefined} onMouseEnter={() => setI(n)} onClick={() => exec(c)}>
              {c.label}
              {c.hint && <span className="kbd">{c.hint}</span>}
            </button>
          ))}
          {!list.length && <div className="p-4 text-center text-sm text-[var(--muted)]">No matching commands</div>}
        </div>
      </div>
    </div>
  )
}

export function Dialogs() {
  const panel = useUi((s) => s.panel)
  switch (panel) {
    case 'export':
      return <ExportDialog />
    case 'import':
      return <ImportDialog />
    case 'mermaid':
      return <MermaidDialog />
    case 'templates':
      return <TemplatesDialog />
    case 'shortcuts':
      return <ShortcutsDialog />
    case 'palette':
      return <CommandPalette />
    default:
      return null
  }
}
