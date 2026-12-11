import { create } from 'zustand'
import type { Pt, Rect, Viewport } from '../model/types'
import { getState } from '../model/store'

/** Transient, non-persisted canvas UI state (overlays, drafts). */
interface UiState {
  size: { w: number; h: number }
  marquee: Rect | null
  guides: { x?: number; y?: number }[]
  bindTarget: string | null
  draft: { points: [number, number, number][]; highlighter: boolean } | null
  laser: { x: number; y: number; t: number }[]
  erasing: string[]
  spaceDown: boolean
  cursorWorld: Pt
  dark: boolean
  panel: null | 'export' | 'import' | 'mermaid' | 'palette' | 'shortcuts' | 'templates'
  set(p: Partial<Omit<UiState, 'set'>>): void
}

const prefersDark = () => {
  try {
    const s = localStorage.getItem('vibeboard:theme')
    if (s) return s === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

export const useUi = create<UiState>((set) => ({
  size: { w: 1, h: 1 },
  marquee: null,
  guides: [],
  bindTarget: null,
  draft: null,
  laser: [],
  erasing: [],
  spaceDown: false,
  cursorWorld: { x: 0, y: 0 },
  dark: typeof window !== 'undefined' ? prefersDark() : false,
  panel: null,
  set: (p) => set(p),
}))

export function setDark(dark: boolean) {
  useUi.getState().set({ dark })
  try {
    localStorage.setItem('vibeboard:theme', dark ? 'dark' : 'light')
  } catch {
    /* ignore */
  }
  document.documentElement.classList.toggle('dark', dark)
}

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 32
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

export const screenToWorld = (p: Pt, vp: Viewport): Pt => ({ x: (p.x - vp.x) / vp.zoom, y: (p.y - vp.y) / vp.zoom })
export const worldToScreen = (p: Pt, vp: Viewport): Pt => ({ x: p.x * vp.zoom + vp.x, y: p.y * vp.zoom + vp.y })

export function zoomAt(screenPt: Pt, nextZoom: number) {
  const { viewport, setViewport } = getState()
  const z = clampZoom(nextZoom)
  const k = z / viewport.zoom
  setViewport({ zoom: z, x: screenPt.x - (screenPt.x - viewport.x) * k, y: screenPt.y - (screenPt.y - viewport.y) * k })
}

export function zoomBy(factor: number) {
  const { size } = useUi.getState()
  zoomAt({ x: size.w / 2, y: size.h / 2 }, getState().viewport.zoom * factor)
}

export function zoomToRect(r: Rect | null, maxZoom = 1, padding = 80) {
  const { size } = useUi.getState()
  const { setViewport } = getState()
  if (!r) {
    setViewport({ x: size.w / 2, y: size.h / 2, zoom: 1 })
    return
  }
  const z = clampZoom(Math.min(maxZoom, (size.w - padding * 2) / Math.max(r.w, 1), (size.h - padding * 2) / Math.max(r.h, 1)))
  setViewport({ zoom: z, x: size.w / 2 - (r.x + r.w / 2) * z, y: size.h / 2 - (r.y + r.h / 2) * z })
}

export function visibleWorldRect(): Rect {
  const { size } = useUi.getState()
  const vp = getState().viewport
  return { x: -vp.x / vp.zoom, y: -vp.y / vp.zoom, w: size.w / vp.zoom, h: size.h / vp.zoom }
}

export function viewportCenterWorld(): Pt {
  const r = visibleWorldRect()
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

/** Notes created in this session animate in once ("land"); ids are dropped once the animation is over. */
export const landing = new Set<string>()
export function markLanding(id: string) {
  landing.add(id)
  setTimeout(() => landing.delete(id), 600)
}
