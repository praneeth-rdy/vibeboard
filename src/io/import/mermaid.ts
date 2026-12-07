import type { El, MindNodeEl } from '../../model/types'
import { MIND_COLORS, createMindNode, defaultStyle, layoutWidget } from '../../model/factory'
import { fromExcalidraw } from './excalidraw'

const DIAGRAM_RE = /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|gantt|pie|mindmap|timeline|quadrantChart|journey|gitGraph|swimlane-beta)\b/

/** Lines of the definition after front matter, with comments and blank lines removed. */
function meaningfulLines(def: string): string[] {
  let lines = def.replace(/\r\n?/g, '\n').split('\n')
  const first = lines.findIndex((l) => l.trim())
  if (first >= 0 && lines[first].trim() === '---') {
    const end = lines.findIndex((l, i) => i > first && l.trim() === '---')
    if (end > 0) lines = lines.slice(end + 1)
  }
  return lines.filter((l) => l.trim() && !l.trim().startsWith('%%'))
}

export function looksLikeMermaid(text: string): boolean {
  const first = meaningfulLines(text)[0]
  return !!first && DIAGRAM_RE.test(first.trim())
}

const SHAPES: [string, string][] = [
  ['((', '))'],
  ['))', '(('],
  ['{{', '}}'],
  ['(-', '-)'],
  ['(', ')'],
  [')', '('],
  ['[', ']'],
]

export function mindNodeText(raw: string): string {
  let s = raw.trim().replace(/:::.*$/, '').trim()
  for (const [open, close] of SHAPES) {
    const i = s.indexOf(open)
    if (i < 0 || !s.endsWith(close) || i + open.length > s.length - close.length) continue
    if (!/^[\w-]*$/.test(s.slice(0, i))) continue
    s = s.slice(i + open.length, s.length - close.length).trim()
    break
  }
  if (/^".*"$/s.test(s)) s = s.slice(1, -1)
  if (/^`.*`$/s.test(s)) s = s.slice(1, -1)
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .trim()
}

const H_GAP = 64
const V_GAP = 14

export function parseMindmap(def: string): MindNodeEl[] {
  const lines = meaningfulLines(def)
  if (!lines.length || !/^mindmap\b/.test(lines[0].trim())) throw new Error('Not a Mermaid mindmap')
  const indentOf = (l: string) => l.match(/^\s*/)![0].replace(/\t/g, '    ').length
  const nodes: MindNodeEl[] = []
  const stack: { indent: number; node: MindNodeEl }[] = []
  const kids = new Map<string, MindNodeEl[]>()
  let root: MindNodeEl | undefined
  for (const line of lines.slice(1)) {
    const t = line.trim()
    if (t.startsWith('::icon(') || t.startsWith(':::')) continue
    const text = mindNodeText(t)
    const indent = indentOf(line)
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop()
    // lines dedented past the root are lenient: attach them to the root
    const parent = stack[stack.length - 1]?.node ?? root
    if (!parent) {
      root = createMindNode(0, 0, text, defaultStyle())
      nodes.push(root)
      stack.push({ indent, node: root })
      continue
    }
    const siblings = kids.get(parent.id) ?? []
    const child = createMindNode(0, 0, text, defaultStyle(), parent.id)
    if (parent === root) {
      child.style.stroke = MIND_COLORS[siblings.length % MIND_COLORS.length]
      child.side = siblings.length % 2 === 0 ? 'right' : 'left'
    } else {
      child.style.stroke = parent.style.stroke
      child.side = parent.side
    }
    child.style.fill = '#ffffff'
    layoutWidget(child)
    siblings.push(child)
    kids.set(parent.id, siblings)
    nodes.push(child)
    stack.push({ indent, node: child })
  }
  if (!root) throw new Error('The mindmap is empty')

  const heights = new Map<string, number>()
  const subtreeH = (n: MindNodeEl): number => {
    const hit = heights.get(n.id)
    if (hit !== undefined) return hit
    const ks = kids.get(n.id) ?? []
    const h = Math.max(n.h, ks.reduce((s, k) => s + subtreeH(k), 0) + V_GAP * Math.max(0, ks.length - 1))
    heights.set(n.id, h)
    return h
  }
  const place = (n: MindNodeEl, dir: 1 | -1, ks: MindNodeEl[]) => {
    const cy = n.y + n.h / 2
    const total = ks.reduce((s, k) => s + subtreeH(k), 0) + V_GAP * Math.max(0, ks.length - 1)
    let y = cy - total / 2
    for (const k of ks) {
      const h = subtreeH(k)
      k.x = dir === 1 ? n.x + n.w + H_GAP : n.x - H_GAP - k.w
      k.y = y + h / 2 - k.h / 2
      place(k, dir, kids.get(k.id) ?? [])
      y += h + V_GAP
    }
  }
  root.x = -root.w / 2
  root.y = -root.h / 2
  const top = kids.get(root.id) ?? []
  place(root, 1, top.filter((k) => k.side !== 'left'))
  place(root, -1, top.filter((k) => k.side === 'left'))
  return nodes
}

export async function fromMermaid(def: string): Promise<El[]> {
  const lines = meaningfulLines(def)
  if (!lines.length) throw new Error('The Mermaid definition is empty')
  if (/^mindmap\b/.test(lines[0].trim())) return parseMindmap(def)
  const { parseMermaidToExcalidraw } = await import('@excalidraw/mermaid-to-excalidraw')
  let res: { elements: unknown[]; files?: unknown }
  try {
    res = (await parseMermaidToExcalidraw(def, { themeVariables: { fontSize: '18px' } })) as { elements: unknown[]; files?: unknown }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`Couldn't parse the Mermaid diagram: ${msg.split('\n').slice(0, 3).join(' ').slice(0, 300)}`)
  }
  const els = fromExcalidraw(res.elements, (res.files ?? undefined) as Record<string, { dataURL: string; mimeType?: string }> | undefined)
  if (!els.length) throw new Error('The Mermaid diagram produced nothing to import')
  return els
}
