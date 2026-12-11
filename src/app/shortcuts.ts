import { useEffect } from 'react'
import { cloneElements, getState, selectedElements, type Tool } from '../model/store'
import {
  addMindChild,
  addMindSibling,
  deleteSelection,
  duplicateSelection,
  groupSelection,
  nudge,
  placeElements,
  reorder,
  selectAll,
  toggleLock,
  ungroupSelection,
  zoomToFit,
  zoomToSelection,
} from '../model/commands'
import { useUi, zoomAt, zoomBy } from '../canvas/ui'
import { getBounds, unionRects } from '../model/geometry'
import { createText } from '../model/factory'
import type { El } from '../model/types'
import { importIntoBoard, importTextIntoBoard } from './importing'
import { withActivity } from '../ui/Activity'
import { normalizeElements } from '../io/format'

export const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  '1': 'select',
  h: 'hand',
  r: 'rect',
  o: 'ellipse',
  d: 'diamond',
  a: 'arrow',
  l: 'line',
  p: 'pen',
  t: 'text',
  s: 'sticky',
  e: 'eraser',
  k: 'laser',
  f: 'frame',
  m: 'mindmap',
  n: 'todo',
  b: 'table',
  g: 'logic',
  y: 'highlighter',
}

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

const CLIP_TYPE = 'vibeboard/clipboard'

function copySelection(e?: ClipboardEvent) {
  const st = getState()
  const ids = new Set(st.selection)
  const els = st.order.filter((id) => ids.has(id)).map((id) => st.elements[id])
  if (!els.length) return false
  const payload = JSON.stringify({ type: CLIP_TYPE, elements: els })
  if (e?.clipboardData) {
    e.clipboardData.setData('text/plain', payload)
    e.preventDefault()
  } else {
    navigator.clipboard?.writeText(payload).catch(() => {})
  }
  return true
}

function pasteElements(els: El[]) {
  const clones = cloneElements(els)
  placeElements(clones, useUi.getState().cursorWorld)
  getState().addElements(clones)
}

export function useBoardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const st = getState()
      const ui = useUi.getState()
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()

      if (e.key === ' ' && !e.repeat) {
        ui.set({ spaceDown: true })
        e.preventDefault()
        return
      }
      if (mod && k === 'k') {
        e.preventDefault()
        ui.set({ panel: ui.panel === 'palette' ? null : 'palette' })
        return
      }
      if (ui.panel) {
        if (e.key === 'Escape') ui.set({ panel: null })
        return
      }
      if (mod) {
        if (k === 'z' && !e.shiftKey) st.undo()
        else if ((k === 'z' && e.shiftKey) || k === 'y') st.redo()
        else if (k === 'd') duplicateSelection()
        else if (k === 'a') selectAll()
        else if (k === 'g' && e.shiftKey) ungroupSelection()
        else if (k === 'g') groupSelection()
        else if (k === 'l' && e.shiftKey) toggleLock()
        else if (e.key === ']') reorder(e.shiftKey ? 'front' : 'forward')
        else if (e.key === '[') reorder(e.shiftKey ? 'back' : 'backward')
        else if (e.key === '=' || e.key === '+') zoomBy(1.2)
        else if (e.key === '-') zoomBy(1 / 1.2)
        else if (e.key === '0') zoomAt({ x: ui.size.w / 2, y: ui.size.h / 2 }, 1)
        else if (k === 'e' && e.shiftKey) ui.set({ panel: 'export' })
        else if (k === 'o') ui.set({ panel: 'import' })
        else return
        e.preventDefault()
        return
      }
      if (e.shiftKey && e.key === '!') return void zoomToFit()
      if (e.shiftKey && e.key === '@') return void zoomToSelection()
      if (e.shiftKey && e.code === 'Digit1') return void zoomToFit()
      if (e.shiftKey && e.code === 'Digit2') return void zoomToSelection()
      if (e.key === '?') return void ui.set({ panel: 'shortcuts' })

      const sel = selectedElements()
      // mind-map keyboard flow
      if (sel.length === 1 && sel[0].type === 'mindnode') {
        if (e.key === 'Tab') {
          e.preventDefault()
          addMindChild(sel[0].id)
          return
        }
        if (e.key === 'Enter' && sel[0].parentId) {
          e.preventDefault()
          addMindSibling(sel[0].id)
          return
        }
      }

      switch (e.key) {
        case 'Escape':
          if (st.selection.length) st.setSelection([])
          else st.setTool('select')
          return
        case 'Delete':
        case 'Backspace':
          e.preventDefault()
          deleteSelection()
          return
        case 'Enter':
          if (sel.length === 1) {
            e.preventDefault()
            const el = sel[0]
            const f = ['shape', 'text', 'sticky', 'connector', 'mindnode'].includes(el.type) ? { kind: 'text' as const } : ['frame', 'todo', 'habit', 'table'].includes(el.type) ? { kind: 'title' as const } : null
            if (f) st.setEditing({ id: el.id, field: f })
          }
          return
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          if (!sel.length) return
          e.preventDefault()
          const d = e.shiftKey ? 10 : 1
          nudge(e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0)
          return
        }
      }
      if (e.altKey || e.shiftKey) return
      const tool = TOOL_KEYS[k]
      if (tool) {
        st.setTool(tool)
        e.preventDefault()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') useUi.getState().set({ spaceDown: false })
    }
    const onBlur = () => useUi.getState().set({ spaceDown: false })

    const onCopy = (e: ClipboardEvent) => {
      if (isTyping(e.target) || getState().editing) return
      copySelection(e)
    }
    const onCut = (e: ClipboardEvent) => {
      if (isTyping(e.target) || getState().editing) return
      if (copySelection(e)) deleteSelection()
    }
    const onPaste = async (e: ClipboardEvent) => {
      if (isTyping(e.target) || getState().editing || useUi.getState().panel) return
      const dt = e.clipboardData
      if (!dt) return
      const files = [...dt.files]
      if (files.length) {
        e.preventDefault()
        for (const f of files) await importIntoBoard(f, useUi.getState().cursorWorld)
        return
      }
      const text = dt.getData('text/plain')
      if (!text) return
      e.preventDefault()
      try {
        const data = JSON.parse(text)
        if (data?.type === CLIP_TYPE && Array.isArray(data.elements)) {
          pasteElements(normalizeElements(data.elements).elements)
          return
        }
      } catch {
        /* not our JSON */
      }
      if (await withActivity('Importing pasted text', () => importTextIntoBoard(text, useUi.getState().cursorWorld))) return
      const st = getState()
      const p = useUi.getState().cursorWorld
      const t = createText(p.x, p.y, text.slice(0, 20000), { ...st.style })
      st.addElements([t])
    }

    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('copy', onCopy)
    window.addEventListener('cut', onCut)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('copy', onCopy)
      window.removeEventListener('cut', onCut)
      window.removeEventListener('paste', onPaste)
    }
  }, [])
}

export function selectionBounds() {
  const st = getState()
  return unionRects(selectedElements().map((e) => getBounds(e, st.elements)))
}
