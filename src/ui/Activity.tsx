import { create } from 'zustand'
import { DotRide } from '../brand/motion'

/*
 * "Working" indicator for imports and other long operations: a small pill at the top with the
 * brand's dot-ride animation. It only appears if the work takes longer than a moment, and it
 * never blocks the canvas.
 */
const useActivity = create<{ jobs: { id: number; label: string }[] }>(() => ({ jobs: [] }))
let n = 0

export async function withActivity<T>(label: string, work: () => Promise<T>): Promise<T> {
  const id = ++n
  const show = setTimeout(() => useActivity.setState((s) => ({ jobs: [...s.jobs, { id, label }] })), 250)
  try {
    return await work()
  } finally {
    clearTimeout(show)
    useActivity.setState((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }))
  }
}

export function ActivityPill() {
  const job = useActivity((s) => s.jobs[s.jobs.length - 1])
  if (!job) return null
  return (
    <div className="pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2" role="status">
      <div className="pop panel flex items-center gap-2.5 rounded-full py-1 pr-4 pl-2 text-[13px] text-[var(--text)] shadow-[var(--shadow-lg)]">
        <DotRide width={44} label={job.label} />
        <span className="max-w-[50vw] truncate">{job.label}</span>
      </div>
    </div>
  )
}
