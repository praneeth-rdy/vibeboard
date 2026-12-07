import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Minimal click-to-toggle popover that closes on outside click / Escape. */
export function Popover({
  trigger,
  children,
  side = 'bottom',
  align = 'start',
  className = '',
}: {
  trigger: (open: boolean, toggle: () => void) => ReactNode
  children: ReactNode | ((close: () => void) => ReactNode)
  side?: 'bottom' | 'top' | 'right'
  align?: 'start' | 'center' | 'end'
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  const pos =
    side === 'bottom' ? 'top-full mt-2' : side === 'top' ? 'bottom-full mb-2' : 'left-full ml-2 top-0'
  const al = side === 'right' ? '' : align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'
  const close = () => setOpen(false)
  return (
    <div ref={ref} className="relative" data-ui>
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div className={`pop panel absolute z-40 rounded-2xl p-2 ${pos} ${al} ${className}`}>{typeof children === 'function' ? children(close) : children}</div>
      )}
    </div>
  )
}

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="group relative">
      {children}
      <div className="pointer-events-none absolute top-full left-1/2 z-50 mt-2 -translate-x-1/2 rounded-lg bg-[#0e0e14] px-2 py-1 text-[11px] font-medium whitespace-nowrap text-white opacity-0 transition-opacity delay-300 group-hover:opacity-100">
        {label}
      </div>
    </div>
  )
}
