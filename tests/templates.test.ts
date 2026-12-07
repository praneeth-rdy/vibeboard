import { describe, expect, it } from 'vitest'
import { TEMPLATES } from '../src/templates'
import type { El } from '../src/model/types'

const rectsOverlap = (a: El, b: El) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('templates', () => {
  it('has unique template ids and includes blank', () => {
    const ids = TEMPLATES.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('blank')
    expect(TEMPLATES.find((t) => t.id === 'blank')!.build()).toEqual([])
  })

  for (const t of TEMPLATES) {
    describe(t.id, () => {
      it('builds without throwing', () => {
        expect(() => t.build()).not.toThrow()
        if (t.id !== 'blank') expect(t.build().length).toBeGreaterThan(0)
      })

      it('has unique ids within a build', () => {
        const els = t.build()
        const ids = els.map((e) => e.id)
        expect(new Set(ids).size).toBe(ids.length)
      })

      it('binds connectors only to elements in the same build', () => {
        const els = t.build()
        const ids = new Set(els.map((e) => e.id))
        for (const el of els) {
          if (el.type !== 'connector') continue
          if (el.start) expect(ids.has(el.start.id)).toBe(true)
          if (el.end) expect(ids.has(el.end.id)).toBe(true)
        }
      })

      it('resolves mind-map parent ids', () => {
        const els = t.build()
        const ids = new Set(els.map((e) => e.id))
        for (const el of els) {
          if (el.type === 'mindnode' && el.parentId) expect(ids.has(el.parentId)).toBe(true)
        }
      })

      it('has finite geometry', () => {
        for (const el of t.build()) {
          for (const v of [el.x, el.y, el.w, el.h]) expect(Number.isFinite(v)).toBe(true)
        }
      })

      it('produces fresh ids on every build', () => {
        const a = t.build().map((e) => e.id)
        const b = new Set(t.build().map((e) => e.id))
        for (const id of a) expect(b.has(id)).toBe(false)
      })
    })
  }

  it('mind map has a single root and nodes do not overlap', () => {
    const els = TEMPLATES.find((t) => t.id === 'mindmap')!.build().filter((e) => e.type === 'mindnode')
    expect(els.filter((e) => e.type === 'mindnode' && !e.parentId)).toHaveLength(1)
    for (let i = 0; i < els.length; i++)
      for (let j = i + 1; j < els.length; j++) expect(rectsOverlap(els[i], els[j])).toBe(false)
  })

  it('brainstorm stickies do not overlap each other or the cloud', () => {
    const els = TEMPLATES.find((t) => t.id === 'brainstorm')!.build().filter((e) => e.type !== 'connector')
    for (let i = 0; i < els.length; i++)
      for (let j = i + 1; j < els.length; j++) expect(rectsOverlap(els[i], els[j])).toBe(false)
  })
})
