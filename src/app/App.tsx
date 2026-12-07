import { useEffect, useState } from 'react'
import { Dashboard } from '../ui/Dashboard'
import { BoardPage } from './BoardPage'
import { Toaster } from '../ui/Toast'

type Route = { name: 'home' } | { name: 'board'; id: string }

function parse(hash: string): Route {
  const m = hash.match(/^#\/b\/([\w-]+)/)
  return m ? { name: 'board', id: m[1] } : { name: 'home' }
}

export const navigate = (to: string) => {
  window.location.hash = to
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash))
  useEffect(() => {
    const on = () => setRoute(parse(window.location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return (
    <>
      {route.name === 'board' ? <BoardPage key={route.id} id={route.id} /> : <Dashboard />}
      <Toaster />
    </>
  )
}
