import type { El, LogicEl } from '../model/types'

/** Evaluate a logic-gate circuit wired with connectors. Returns output value per logic element id. */
export function evaluateLogic(els: Record<string, El>): Map<string, boolean> {
  const inputs = new Map<string, string[]>()
  let any = false
  for (const el of Object.values(els)) {
    if (el.type === 'logic') any = true
    if (el.type !== 'connector' || !el.start || !el.end) continue
    const src = els[el.start.id]
    const dst = els[el.end.id]
    if (src?.type !== 'logic' || dst?.type !== 'logic') continue
    const list = inputs.get(dst.id) ?? []
    list.push(src.id)
    inputs.set(dst.id, list)
  }
  const out = new Map<string, boolean>()
  if (!any) return out
  const visiting = new Set<string>()
  const val = (id: string): boolean => {
    if (out.has(id)) return out.get(id)!
    if (visiting.has(id)) return false // cycle
    const el = els[id] as LogicEl | undefined
    if (!el || el.type !== 'logic') return false
    visiting.add(id)
    const ins = (inputs.get(id) ?? [])
      .slice()
      .sort((a, b) => (els[a]?.y ?? 0) - (els[b]?.y ?? 0))
      .map(val)
    let v: boolean
    switch (el.gate) {
      case 'IN':
        v = !!el.value
        break
      case 'OUT':
        v = ins.some(Boolean)
        break
      case 'NOT':
        v = !ins[0]
        break
      case 'AND':
        v = ins.length > 0 && ins.every(Boolean)
        break
      case 'NAND':
        v = !(ins.length > 0 && ins.every(Boolean))
        break
      case 'OR':
        v = ins.some(Boolean)
        break
      case 'NOR':
        v = !ins.some(Boolean)
        break
      case 'XOR':
        v = ins.filter(Boolean).length % 2 === 1
        break
      case 'XNOR':
        v = ins.filter(Boolean).length % 2 === 0
        break
    }
    visiting.delete(id)
    out.set(id, v)
    return v
  }
  for (const el of Object.values(els)) if (el.type === 'logic') val(el.id)
  return out
}

/** Gate body path in local coordinates (w x h). */
export function gatePath(gate: LogicEl['gate'], w: number, h: number) {
  const x0 = w * 0.18
  const x1 = w * 0.78
  const bw = x1 - x0
  const bubble = gate === 'NAND' || gate === 'NOR' || gate === 'XNOR' || gate === 'NOT'
  let body: string
  let extra = ''
  switch (gate) {
    case 'AND':
    case 'NAND': {
      const xm = x1 - h / 2
      body = `M${x0},0 L${xm},0 A${h / 2},${h / 2} 0 0 1 ${xm},${h} L${x0},${h} Z`
      break
    }
    case 'OR':
    case 'NOR':
    case 'XOR':
    case 'XNOR':
      body = `M${x0},0 Q${x0 + bw * 0.6},0 ${x1},${h / 2} Q${x0 + bw * 0.6},${h} ${x0},${h} Q${x0 + bw * 0.3},${h / 2} ${x0},0 Z`
      if (gate === 'XOR' || gate === 'XNOR') extra = `M${x0 - 8},0 Q${x0 - 8 + bw * 0.3},${h / 2} ${x0 - 8},${h}`
      break
    case 'NOT':
      body = `M${x0},${h * 0.1} L${x1},${h / 2} L${x0},${h * 0.9} Z`
      break
    default:
      body = ''
  }
  const outX = bubble ? x1 + 10 : x1
  const inputs = gate === 'NOT' ? [h / 2] : [h * 0.3, h * 0.7]
  const leads =
    inputs.map((y) => `M0,${y} L${gate.startsWith('X') || gate === 'NOR' || gate === 'OR' ? x0 + bw * 0.12 : x0},${y}`).join(' ') +
    ` M${outX},${h / 2} L${w},${h / 2}`
  return { body, extra, leads, bubble: bubble ? { cx: x1 + 5, cy: h / 2, r: 5 } : null }
}
