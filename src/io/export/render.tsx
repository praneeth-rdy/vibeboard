import { renderToStaticMarkup } from 'react-dom/server'
import type { El, Rect, Scene } from '../../model/types'
import { expand, getBounds, unionRects } from '../../model/geometry'
import { ElementView, MindLinks } from '../../canvas/renderers/ElementView'
import { evaluateLogic } from '../../canvas/logic'

import caveat400 from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url'
import grotesk400 from '@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff2?url'
import grotesk500 from '@fontsource/space-grotesk/files/space-grotesk-latin-500-normal.woff2?url'
import grotesk600 from '@fontsource/space-grotesk/files/space-grotesk-latin-600-normal.woff2?url'
import grotesk700 from '@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2?url'
import mono400 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url'
import mono700 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url'

const FONTS: [string, number, string][] = [
  ['Caveat', 400, caveat400],
  ['Space Grotesk', 400, grotesk400],
  ['Space Grotesk', 500, grotesk500],
  ['Space Grotesk', 600, grotesk600],
  ['Space Grotesk', 700, grotesk700],
  ['JetBrains Mono', 400, mono400],
  ['JetBrains Mono', 700, mono700],
]

let fontCss: Promise<string> | null = null
/** @font-face rules with the fonts inlined, so exported SVG/PNG render identically anywhere. */
export function embeddedFontCss(): Promise<string> {
  if (!fontCss) {
    fontCss = Promise.all(
      FONTS.map(async ([family, weight, url]) => {
        const buf = await (await fetch(url)).arrayBuffer()
        let bin = ''
        const bytes = new Uint8Array(buf)
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        return `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2');}`
      }),
    )
      .then((rules) => rules.join(''))
      .catch((e) => {
        fontCss = null
        throw e
      })
  }
  return fontCss
}

export interface SvgOptions {
  ids?: string[]
  padding?: number
  background?: string | null // null = transparent
  dark?: boolean
  fonts?: boolean
  /** replace images with placeholders (thumbnails) */
  lightweight?: boolean
  /** explicit world rect to render (e.g. a frame) */
  rect?: Rect
}

export function sceneBounds(scene: Scene, ids?: string[]): Rect | null {
  const list = (ids ?? scene.order).map((id) => scene.elements[id]).filter(Boolean)
  return unionRects(list.map((e) => getBounds(e, scene.elements)))
}

export async function renderSvg(scene: Scene, opts: SvgOptions = {}): Promise<{ svg: string; width: number; height: number }> {
  const pad = opts.padding ?? 32
  const ids = opts.ids ?? scene.order
  const idSet = new Set(ids)
  const content = opts.rect ?? sceneBounds(scene, ids) ?? { x: 0, y: 0, w: 1, h: 1 }
  const r = expand(content, pad)
  const width = Math.max(1, Math.ceil(r.w))
  const height = Math.max(1, Math.ceil(r.h))
  const logic = evaluateLogic(scene.elements)
  // when exporting a region, include everything intersecting it
  const ordered = scene.order.filter((id) => idSet.has(id))
  const els: El[] = ordered.map((id) => {
    const el = scene.elements[id]
    if (opts.lightweight && el.type === 'image') return { ...el, src: '' }
    return el
  })
  const bg = opts.background === undefined ? '#ffffff' : opts.background
  const css = opts.fonts === false ? '' : await embeddedFontCss().catch(() => '')
  const markup = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`${r.x} ${r.y} ${width} ${height}`}>
      {css && (
        <defs>
          <style>{css}</style>
        </defs>
      )}
      {bg && <rect x={r.x} y={r.y} width={width} height={height} fill={bg} />}
      <g style={opts.dark ? { filter: 'invert(93%) hue-rotate(180deg)' } : undefined}>
        <MindLinks els={scene.elements} ids={ordered} />
        {els.map((el) =>
          opts.lightweight && el.type === 'image' ? (
            <rect key={el.id} x={el.x} y={el.y} width={el.w} height={el.h} fill="#E9ECEF" />
          ) : (
            <ElementView key={el.id} el={el} els={scene.elements} mode="export" logic={logic} />
          ),
        )}
      </g>
    </svg>,
  )
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${markup}`, width, height }
}

export async function svgToCanvas(svg: string, width: number, height: number, scale: number): Promise<HTMLCanvasElement> {
  const MAX = 16384
  const s = Math.min(scale, MAX / width, MAX / height, Math.sqrt(268_000_000 / (width * height)))
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((res, rej) => {
      img.onload = () => res()
      img.onerror = () => rej(new Error('Could not rasterise the board'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * s))
    canvas.height = Math.max(1, Math.round(height * s))
    const ctx = canvas.getContext('2d')!
    ctx.scale(s, s)
    ctx.drawImage(img, 0, 0, width, height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function renderPng(scene: Scene, opts: SvgOptions & { scale?: number } = {}): Promise<Blob> {
  const { svg, width, height } = await renderSvg(scene, opts)
  const canvas = await svgToCanvas(svg, width, height, opts.scale ?? 2)
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encoding failed'))), 'image/png'))
}

export async function renderPdf(scene: Scene, opts: SvgOptions & { scale?: number; perFrame?: boolean } = {}): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const frames = opts.perFrame ? scene.order.map((id) => scene.elements[id]).filter((e) => e.type === 'frame') : []
  const pages: { rect?: Rect; ids?: string[] }[] = frames.length
    ? frames.map((f) => ({ rect: { x: f.x, y: f.y, w: f.w, h: f.h }, ids: scene.order.filter((id) => intersects(scene, id, f)) }))
    : [{ ids: opts.ids }]
  let pdf: InstanceType<typeof jsPDF> | null = null
  for (const page of pages) {
    const { svg, width, height } = await renderSvg(scene, { ...opts, ids: page.ids, rect: page.rect, padding: page.rect ? 0 : opts.padding })
    const canvas = await svgToCanvas(svg, width, height, opts.scale ?? 2)
    const orientation = width >= height ? 'landscape' : 'portrait'
    if (!pdf) pdf = new jsPDF({ orientation, unit: 'pt', format: [width, height], compress: true })
    else pdf.addPage([width, height], orientation)
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, width, height, undefined, 'FAST')
  }
  return pdf!.output('blob')
}

function intersects(scene: Scene, id: string, frame: El) {
  const b = getBounds(scene.elements[id], scene.elements)
  return b.x < frame.x + frame.w && b.x + b.w > frame.x && b.y < frame.y + frame.h && b.y + b.h > frame.y
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const safeName = (s: string) => (s || 'board').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'board'
