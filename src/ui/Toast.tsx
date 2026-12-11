import { create } from 'zustand'

interface Toast {
  id: number
  text: string
  tone: 'info' | 'error' | 'success'
}

const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }))
let n = 0

export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++n
  useToasts.setState((s) => ({ list: [...s.list, { id, text, tone }] }))
  setTimeout(() => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) })), tone === 'error' ? 6000 : 3000)
}

export function Toaster() {
  const list = useToasts((s) => s.list)
  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={`pop toast max-w-[min(92vw,520px)] rounded-lg px-3.5 py-2 text-[13px] ${t.tone === 'error' ? 'error' : ''}`}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}
