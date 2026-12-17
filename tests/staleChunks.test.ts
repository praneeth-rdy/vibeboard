import { describe, expect, it } from 'vitest'
import { shouldReloadForStaleChunk } from '../src/lib/staleChunks'

function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('reload on a stale lazy file', () => {
  it('reloads once when online, never twice in the same tab', () => {
    const s = memory()
    expect(shouldReloadForStaleChunk(true, s)).toBe(true)
    expect(shouldReloadForStaleChunk(true, s)).toBe(false)
  })

  it('never reloads offline', () => {
    expect(shouldReloadForStaleChunk(false, memory())).toBe(false)
  })
})
