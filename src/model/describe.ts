import type { El } from './types'

const KINDS: [test: (e: El) => boolean, one: string, many: string][] = [
  [(e) => e.type === 'shape', 'shape', 'shapes'],
  [(e) => e.type === 'sticky', 'note', 'notes'],
  [(e) => e.type === 'connector', 'connector', 'connectors'],
  [(e) => e.type === 'text', 'text block', 'text blocks'],
  [(e) => e.type === 'mindnode', 'mind-map node', 'mind-map nodes'],
  [(e) => e.type === 'table', 'table', 'tables'],
  [(e) => e.type === 'todo', 'to-do list', 'to-do lists'],
  [(e) => e.type === 'habit', 'habit tracker', 'habit trackers'],
  [(e) => e.type === 'logic', 'logic gate', 'logic gates'],
  [(e) => e.type === 'freedraw', 'drawing', 'drawings'],
  [(e) => e.type === 'image', 'image', 'images'],
  [(e) => e.type === 'frame', 'frame', 'frames'],
]

/** "Board with 6 shapes, 3 notes and 2 connectors": alt text for board previews. */
export function describeBoard(els: (El | undefined)[]): string {
  const list = els.filter(Boolean) as El[]
  if (!list.length) return 'Empty board'
  const parts: string[] = []
  for (const [test, one, many] of KINDS) {
    const n = list.filter(test).length
    if (n) parts.push(`${n} ${n === 1 ? one : many}`)
  }
  const shown = parts.slice(0, 4)
  const text = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0]
  return `Board with ${text}${parts.length > 4 ? ' and more' : ''}`
}
