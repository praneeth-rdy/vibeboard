import { renderSvg } from '../io/export/render'
import type { Scene } from '../model/types'

/** A light SVG preview for the board list: '' for an empty board, undefined when too large or on failure. */
export async function makeThumbnail(scene: Scene): Promise<string | undefined> {
  if (!scene.order.length) return ''
  try {
    const { svg } = await renderSvg(scene, { fonts: false, lightweight: true, padding: 24, background: null })
    return svg.length < 600_000 ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : undefined
  } catch {
    return undefined
  }
}
