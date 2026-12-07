import type { FontKind } from './types'

export const FONT_FAMILY: Record<FontKind, string> = {
  hand: "Caveat, 'Comic Sans MS', cursive",
  sans: "'Space Grotesk', system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
}

/** Caveat is visually small, so it is drawn larger than the nominal size. */
export const fontScale = (font: FontKind) => (font === 'hand' ? 1.3 : 1)
export const lineHeight = (font: FontKind, size: number) => size * fontScale(font) * 1.25

let ctx: CanvasRenderingContext2D | null | undefined
function getCtx() {
  if (ctx !== undefined) return ctx
  try {
    ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  } catch {
    ctx = null
  }
  return ctx
}

const cache = new Map<string, number>()
export function clearMeasureCache() {
  cache.clear()
}

export function measure(text: string, font: FontKind, size: number, weight = 400): number {
  const px = size * fontScale(font)
  const key = `${font}|${px}|${weight}|${text}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const c = getCtx()
  let w: number
  if (c) {
    c.font = `${weight} ${px}px ${FONT_FAMILY[font]}`
    w = c.measureText(text).width
  } else {
    w = text.length * px * (font === 'mono' ? 0.6 : 0.55)
  }
  if (cache.size > 5000) cache.clear()
  cache.set(key, w)
  return w
}

/** Wrap text into lines that fit maxWidth (honours explicit newlines). */
export function wrap(text: string, font: FontKind, size: number, maxWidth: number, weight = 400): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    if (!isFinite(maxWidth) || measure(para, font, size, weight) <= maxWidth) {
      out.push(para)
      continue
    }
    const words = para.split(/(\s+)/)
    let line = ''
    for (const word of words) {
      const next = line + word
      if (line && measure(next.trimEnd(), font, size, weight) > maxWidth) {
        out.push(line.trimEnd())
        line = word.trimStart()
        // hard-break very long words
        while (line && measure(line, font, size, weight) > maxWidth) {
          let i = line.length - 1
          while (i > 1 && measure(line.slice(0, i), font, size, weight) > maxWidth) i--
          out.push(line.slice(0, i))
          line = line.slice(i)
        }
      } else {
        line = next
      }
    }
    out.push(line.trimEnd())
  }
  return out
}

export function textBlockSize(text: string, font: FontKind, size: number) {
  const lines = text.split('\n')
  const w = Math.max(8, ...lines.map((l) => measure(l, font, size)))
  return { w: Math.ceil(w) + 4, h: Math.ceil(lines.length * lineHeight(font, size)) }
}

/** Truncate a single line with an ellipsis. */
export function ellipsize(text: string, font: FontKind, size: number, maxWidth: number, weight = 400) {
  if (measure(text, font, size, weight) <= maxWidth) return text
  let t = text
  while (t.length > 1 && measure(t + '…', font, size, weight) > maxWidth) t = t.slice(0, -1)
  return t + '…'
}
