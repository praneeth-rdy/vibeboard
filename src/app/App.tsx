import { useEffect, useState } from 'react'
import { Dashboard } from '../ui/Dashboard'
import { BoardPage } from './BoardPage'
import { Toaster } from '../ui/Toast'
import { ActivityPill } from '../ui/Activity'
import { useSync } from '../sync/state'

type Route = { name: 'home' } | { name: 'board'; id: string }

// Clean URLs under the deploy base (e.g. /b/:id). GitHub Pages serves 404.html
// (a copy of index.html) for unknown paths, so a refresh on a deep link boots the app here.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

function parse(path: string): Route {
  const rel = path.startsWith(BASE) ? path.slice(BASE.length) : path
  const m = rel.match(/^\/b\/([\w-]+)/)
  return m ? { name: 'board', id: m[1] } : { name: 'home' }
}

/** Navigate to an app path such as '/' or '/b/:id'. */
export const navigate = (to: string) => {
  const url = BASE + (to.startsWith('/') ? to : '/' + to)
  if (url === window.location.pathname) return
  window.history.pushState(null, '', url)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

// Old hash links (#/b/:id) still open the right board.
function migrateHash() {
  const m = window.location.hash.match(/^#(\/.*)$/)
  if (m) window.history.replaceState(null, '', BASE + m[1])
}

export function App() {
  const [route, setRoute] = useState<Route>(() => {
    migrateHash()
    return parse(window.location.pathname)
  })
  useEffect(() => {
    const on = () => setRoute(parse(window.location.pathname))
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  // Sync bumps a board's epoch when it changes the board locally; the open board then reloads.
  const epoch = useSync((s) => (route.name === 'board' ? (s.epochs[route.id] ?? 0) : 0))
  return (
    <>
      {route.name === 'board' ? <BoardPage key={`${route.id}:${epoch}`} id={route.id} /> : <Dashboard />}
      <ActivityPill />
      <Toaster />
    </>
  )
}
