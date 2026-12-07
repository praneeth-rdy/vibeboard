import type { El } from '../../model/types'
import { createImage } from '../../model/factory'
import { isVibeDoc, parseDoc, xmlToDoc } from '../format'
import { fromExcalidraw } from './excalidraw'
import { fromDrawio } from './drawio'
import { fromMermaid, looksLikeMermaid } from './mermaid'

export type ImportResult = { kind: 'doc'; name: string; elements: El[]; dropped: number } | { kind: 'elements'; elements: El[]; source: string }

const RASTER_MAX = 1600
const SVG_MAX = 1200

const extOf = (name: string) => {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/)
  return m ? m[1] : ''
}
const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'Imported board'

const isExcalidraw = (d: unknown) => {
  const t = d && typeof d === 'object' ? (d as { type?: unknown }).type : undefined
  return t === 'excalidraw' || t === 'excalidraw/clipboard'
}

function fromJson(text: string, fallbackName: string): ImportResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't valid JSON.")
  }
  if (isVibeDoc(data)) {
    const d = parseDoc(data)
    return { kind: 'doc', name: d.name || fallbackName, elements: d.elements, dropped: d.dropped }
  }
  if (isExcalidraw(data)) return { kind: 'elements', elements: fromExcalidraw(data), source: 'excalidraw' }
  throw new Error("This JSON file isn't a vibeboard or Excalidraw file.")
}

const rootTag = (xml: string) => xml.replace(/^﻿/, '').replace(/<\?xml[^>]*\?>/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!DOCTYPE[^>]*>/i, '').trim().match(/^<([A-Za-z_][\w.-]*)/)?.[1]

async function fromXml(text: string, fallbackName: string): Promise<ImportResult> {
  const tag = rootTag(text)
  if (tag === 'vibeboard') {
    const d = parseDoc(xmlToDoc(text))
    return { kind: 'doc', name: d.name || fallbackName, elements: d.elements, dropped: d.dropped }
  }
  if (tag === 'mxfile' || tag === 'mxGraphModel') return { kind: 'elements', elements: await fromDrawio(text), source: 'drawio' }
  throw new Error("This XML file isn't a vibeboard or draw.io file.")
}

const extractMermaid = (md: string) => md.match(/```mermaid[^\n]*\n([\s\S]*?)```/)?.[1] ?? null

async function mermaidResult(def: string): Promise<ImportResult> {
  return { kind: 'elements', elements: await fromMermaid(def), source: 'mermaid' }
}

/* ---------------- images ---------------- */

const readDataURL = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error("Couldn't read the image."))
    r.readAsDataURL(blob)
  })

function bytesToBase64(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function svgSize(svg: string): { w: number; h: number } {
  const tag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? ''
  const attr = (n: string) => tag.match(new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1]
  const len = (v?: string) => (v && !v.trim().endsWith('%') ? parseFloat(v) : NaN)
  let w = len(attr('width'))
  let h = len(attr('height'))
  const vb = attr('viewBox')?.split(/[\s,]+/).map(Number)
  if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
    if (!(w > 0) && !(h > 0)) {
      w = vb[2]
      h = vb[3]
    } else if (!(w > 0)) w = (h * vb[2]) / vb[3]
    else if (!(h > 0)) h = (w * vb[3]) / vb[2]
  }
  if (!(w > 0) || !(h > 0)) return { w: 300, h: 300 }
  const k = Math.min(1, SVG_MAX / Math.max(w, h))
  return { w: Math.round(w * k), h: Math.round(h * k) }
}

async function svgToElement(text: string): Promise<El> {
  if (!/<svg\b/i.test(text)) throw new Error("This SVG file couldn't be read.")
  const { w, h } = svgSize(text)
  const src = 'data:image/svg+xml;base64,' + bytesToBase64(new TextEncoder().encode(text))
  return createImage(0, 0, w, h, src)
}

async function naturalSize(blob: Blob, url: string): Promise<{ w: number; h: number; source: CanvasImageSource | null }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob)
      return { w: bmp.width, h: bmp.height, source: bmp }
    } catch {
      /* fall through to <img> */
    }
  }
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth || 300, h: img.naturalHeight || 300, source: img })
    img.onerror = () => resolve({ w: 300, h: 300, source: null })
    img.src = url
  })
}

export async function imageFileToElement(file: Blob): Promise<El> {
  const type = file.type.toLowerCase()
  const name = file instanceof File ? file.name : ''
  if (type === 'image/svg+xml' || extOf(name) === 'svg') return svgToElement(await file.text())
  if (type && !/^image\/(png|jpe?g|gif|webp)$/.test(type)) throw new Error('Only PNG, JPEG, GIF, WebP and SVG images are supported.')
  let src = await readDataURL(file)
  if (!src.startsWith('data:image/')) throw new Error("This image couldn't be read.")
  const { w, h, source } = await naturalSize(file, src)
  let ow = w
  let oh = h
  const longest = Math.max(w, h)
  if (longest > RASTER_MAX) {
    const k = RASTER_MAX / longest
    ow = Math.round(w * k)
    oh = Math.round(h * k)
    // gifs lose animation either way; only re-encode formats we can write back sensibly
    if (source && !type.includes('gif')) {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = ow
        canvas.height = oh
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(source, 0, 0, ow, oh)
          const jpeg = /jpe?g/.test(type)
          const out = canvas.toDataURL(jpeg ? 'image/jpeg' : 'image/png', jpeg ? 0.9 : undefined)
          if (out.startsWith('data:image/')) src = out
        }
      } catch {
        /* keep the original data, just displayed smaller */
      }
    }
  }
  if (source && 'close' in source && typeof source.close === 'function') source.close()
  return createImage(0, 0, ow, oh, src)
}

/* ---------------- dispatch ---------------- */

const RASTER_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp'])

export async function importFile(file: File): Promise<ImportResult> {
  const ext = extOf(file.name)
  const type = file.type.toLowerCase()
  const fallbackName = baseName(file.name)

  if (RASTER_EXT.has(ext) || ext === 'svg' || /^image\//.test(type)) return { kind: 'elements', elements: [await imageFileToElement(file)], source: 'image' }

  const text = await file.text()
  const trimmed = text.replace(/^﻿/, '').trim()
  if (!trimmed) throw new Error('This file is empty.')

  if (ext === 'json' || ext === 'vibeboard' || ext === 'excalidraw') return fromJson(trimmed, fallbackName)
  if (ext === 'xml' || ext === 'drawio') return fromXml(trimmed, fallbackName)
  if (ext === 'mmd' || ext === 'mermaid' || ext === 'md' || ext === 'markdown' || ext === 'txt') {
    const def = ext === 'md' || ext === 'markdown' ? (extractMermaid(trimmed) ?? trimmed) : trimmed
    if (looksLikeMermaid(def)) return mermaidResult(def)
    throw new Error(ext === 'md' || ext === 'markdown' ? 'No ```mermaid diagram found in this Markdown file.' : "This file doesn't look like a Mermaid diagram.")
  }

  const sniffed = await importText(trimmed, fallbackName)
  if (sniffed) return sniffed
  throw new Error(`Can't import ${ext ? `.${ext}` : 'this kind of'} files. Supported: vibeboard (.json/.xml), Excalidraw, draw.io, Mermaid and images.`)
}

export async function importText(text: string, fallbackName = 'Pasted board'): Promise<ImportResult | null> {
  const t = text.replace(/^﻿/, '').trim()
  if (!t) return null
  if (t.startsWith('{')) {
    let data: unknown
    try {
      data = JSON.parse(t)
    } catch {
      return null
    }
    if (isVibeDoc(data) || isExcalidraw(data)) return fromJson(t, fallbackName)
    return null
  }
  if (t.startsWith('<')) {
    const tag = rootTag(t)
    if (tag === 'vibeboard' || tag === 'mxfile' || tag === 'mxGraphModel') return fromXml(t, fallbackName)
    return null
  }
  const def = extractMermaid(t) ?? t
  if (looksLikeMermaid(def)) return mermaidResult(def)
  return null
}
