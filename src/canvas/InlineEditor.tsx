import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { getState, useBoard } from '../model/store'
import type { El, EditField, FontKind } from '../model/types'
import { FONT_FAMILY, fontScale, lineHeight, wrap } from '../model/text'
import { editKey } from './interactions'
import { addMindChild, addMindSibling, layoutMindmap } from '../model/commands'
import { uid } from '../model/factory'

function readField(el: El, f: EditField): string {
  switch (f.kind) {
    case 'text':
      return 'text' in el ? (el.text as string) : ''
    case 'title':
      return el.type === 'frame' ? el.name : el.type === 'table' ? el.name : el.type === 'todo' || el.type === 'habit' ? el.title : ''
    case 'item':
      return el.type === 'todo' ? (el.items.find((i) => i.id === f.itemId)?.text ?? '') : ''
    case 'habit':
      return el.type === 'habit' ? (el.habits[f.index] ?? '') : ''
    case 'col': {
      if (el.type !== 'table') return ''
      const c = el.columns.find((c) => c.id === f.colId)
      return c ? c[f.part] : ''
    }
  }
}

function writeField(el: El, f: EditField, v: string) {
  switch (f.kind) {
    case 'text':
      if ('text' in el) (el as { text: string }).text = v
      return
    case 'title':
      if (el.type === 'frame' || el.type === 'table') el.name = v
      else if (el.type === 'todo' || el.type === 'habit') el.title = v
      return
    case 'item':
      if (el.type === 'todo') {
        const it = el.items.find((i) => i.id === f.itemId)
        if (it) it.text = v
      }
      return
    case 'habit':
      if (el.type === 'habit' && f.index < el.habits.length) el.habits[f.index] = v
      return
    case 'col':
      if (el.type === 'table') {
        const c = el.columns.find((c) => c.id === f.colId)
        if (c) c[f.part] = v
      }
  }
}

/** Remove things whose text was cleared (empty text element, todo item, column, habit). */
function cleanupEmpty(id: string, f: EditField) {
  const st = getState()
  const el = st.elements[id]
  if (!el) return
  const v = readField(el, f).trim()
  if (v) return
  if (f.kind === 'text' && el.type === 'text') {
    st.mutate((d) => {
      delete d.elements[id]
      d.order = d.order.filter((x) => x !== id)
    }, { history: false })
    st.setSelection([])
    return
  }
  if (f.kind === 'item' || f.kind === 'habit' || (f.kind === 'col' && f.part === 'name')) {
    st.updateElement(
      id,
      (e) => {
        if (f.kind === 'item' && e.type === 'todo') e.items = e.items.filter((i) => i.id !== f.itemId)
        if (f.kind === 'col' && e.type === 'table') e.columns = e.columns.filter((c) => c.id !== f.colId)
        if (f.kind === 'habit' && e.type === 'habit') {
          e.habits.splice(f.index, 1)
          const cells: Record<string, boolean> = {}
          for (const [k, val] of Object.entries(e.cells)) {
            const [hi, di] = k.split(':').map(Number)
            if (hi === f.index) continue
            cells[`${hi > f.index ? hi - 1 : hi}:${di}`] = val
          }
          e.cells = cells
        }
      },
      { history: false },
    )
  }
}

function fieldFont(el: El, f: EditField): { font: FontKind; size: number; weight: number; align: 'left' | 'center' | 'right' } {
  const s = el.style
  if (f.kind === 'title') {
    if (el.type === 'frame') return { font: 'sans', size: 14, weight: 600, align: 'left' }
    if (el.type === 'table') return { font: s.font, size: s.fontSize + 2, weight: 700, align: 'left' }
    return { font: 'sans', size: 17, weight: 700, align: 'left' }
  }
  if (f.kind === 'col') return { font: s.font, size: s.fontSize, weight: 400, align: f.part === 'dtype' ? 'right' : 'left' }
  if (f.kind === 'item' || f.kind === 'habit') return { font: s.font, size: s.fontSize, weight: 400, align: 'left' }
  if (el.type === 'mindnode') return { font: s.font, size: s.fontSize, weight: el.parentId ? 500 : 700, align: 'center' }
  if (el.type === 'text') return { font: s.font, size: s.fontSize, weight: 400, align: 'left' }
  if (el.type === 'sticky') return { font: s.font, size: s.fontSize, weight: 400, align: s.textAlign }
  return { font: s.font, size: s.fontSize, weight: 400, align: s.textAlign }
}

export function InlineEditor({ containerRef }: { containerRef: RefObject<HTMLDivElement | null> }) {
  const editing = useBoard((s) => s.editing)
  const elements = useBoard((s) => s.elements)
  const vp = useBoard((s) => s.viewport)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const dirty = useRef(false)
  const closed = useRef(false)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  const el = editing ? elements[editing.id] : undefined
  const key = editing ? editKey(editing.field) : ''

  useLayoutEffect(() => {
    if (!editing || !containerRef.current) {
      setBox(null)
      return
    }
    const node = containerRef.current.querySelector(`[data-el="${CSS.escape(editing.id)}"] [data-edit="${CSS.escape(key)}"]`)
    if (!node) {
      setBox(null)
      return
    }
    const r = node.getBoundingClientRect()
    const c = containerRef.current.getBoundingClientRect()
    setBox({ x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height })
  }, [editing, key, el, vp, containerRef])

  useLayoutEffect(() => {
    dirty.current = false
    closed.current = false
  }, [editing?.id, key])

  // the textarea only mounts once its position is measured, so focus it then
  const hasBox = !!box
  useLayoutEffect(() => {
    const ta = taRef.current
    if (ta && hasBox) {
      ta.focus()
      ta.select()
    }
  }, [editing?.id, key, hasBox])

  if (!editing || !el || !box) return null

  const value = readField(el, editing.field)
  const f = fieldFont(el, editing.field)
  const z = vp.zoom
  const px = f.size * fontScale(f.font) * z
  const lh = lineHeight(f.font, f.size) * z
  const multiline = editing.field.kind === 'text' && el.type !== 'mindnode'

  // match the renderer's padding / vertical centring
  let padX = 0
  let padTop = 0
  let width = box.w
  if (editing.field.kind === 'text') {
    if (el.type === 'shape') {
      padX = (el.kind === 'diamond' ? el.w * 0.18 : 10) * z
      const lines = wrap(value || ' ', f.font, f.size, Math.max(10, el.w - (padX / z) * 2)).length
      padTop = Math.max(0, (box.h - lines * lh) / 2)
    } else if (el.type === 'sticky') {
      padX = 16 * z
      padTop = 16 * z
    } else if (el.type === 'mindnode') {
      padX = 16 * z
      padTop = Math.max(0, (box.h - lh * value.split('\n').length) / 2)
    } else if (el.type === 'text') {
      width = Math.max(box.w + 40, 60)
    } else if (el.type === 'connector') {
      width = Math.max(160, box.w)
    }
  } else if (editing.field.kind === 'item' || editing.field.kind === 'habit' || editing.field.kind === 'col' || editing.field.kind === 'title') {
    padTop = Math.max(0, (box.h - lh) / 2)
    if (editing.field.kind === 'title' && el.type === 'table') padX = 12 * z
  }

  const close = () => {
    if (closed.current) return
    closed.current = true
    const { id, field } = editing
    cleanupEmpty(id, field)
    const cur = getState().elements[id]
    if (cur?.type === 'mindnode') layoutMindmap(id)
    if (getState().editing?.id === id && editKey(getState().editing!.field) === editKey(field)) getState().setEditing(null)
  }

  const onChange = (v: string) => {
    const st = getState()
    if (!dirty.current) {
      st.checkpoint()
      dirty.current = true
    }
    st.updateElement(editing.id, (e) => writeField(e, editing.field, v), { history: false })
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation()
    const { id, field } = editing
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault()
      close()
      return
    }
    if (el.type === 'mindnode' && e.key === 'Tab') {
      e.preventDefault()
      close()
      addMindChild(id)
      return
    }
    if (e.key === 'Enter' && !e.shiftKey && !multiline) {
      e.preventDefault()
      if (el.type === 'mindnode') {
        close()
        if (el.parentId && value.trim()) addMindSibling(id)
        return
      }
      if (field.kind === 'item' && value.trim() && el.type === 'todo') {
        close()
        const nid = uid()
        getState().updateElement(id, (x) => {
          if (x.type !== 'todo') return
          const i = x.items.findIndex((it) => it.id === field.itemId)
          x.items.splice(i + 1, 0, { id: nid, text: '', done: false })
        })
        getState().setEditing({ id, field: { kind: 'item', itemId: nid } })
        return
      }
      if (field.kind === 'col' && field.part === 'name' && value.trim()) {
        close()
        getState().setEditing({ id, field: { kind: 'col', colId: field.colId, part: 'dtype' } })
        return
      }
      close()
    }
  }

  return (
    <textarea
      ref={taRef}
      data-ui
      className="inline-editor absolute resize-none overflow-hidden bg-transparent outline-none"
      spellCheck={false}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={close}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        left: el.type === 'connector' ? box.x + box.w / 2 - width / 2 : box.x,
        top: box.y,
        width,
        height: Math.max(box.h, lh + padTop),
        padding: `${padTop}px ${padX}px 0 ${padX}px`,
        fontFamily: FONT_FAMILY[f.font],
        fontSize: px,
        fontWeight: f.weight,
        lineHeight: `${lh}px`,
        textAlign: el.type === 'connector' ? 'center' : f.align,
        color: el.type === 'mindnode' && !el.parentId ? '#fff' : el.type === 'sticky' ? '#1e1e24' : el.style.stroke === 'transparent' ? '#1e1e24' : el.style.stroke,
        whiteSpace: multiline ? 'pre-wrap' : 'pre',
        caretColor: '#2E4A9E',
      }}
    />
  )
}
