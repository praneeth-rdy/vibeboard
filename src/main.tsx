import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './app/App'
import { useUi } from './canvas/ui'
import { useBoard } from './model/store'
import { clearMeasureCache } from './model/text'
import { relayoutAll } from './model/commands'

document.documentElement.classList.toggle('dark', useUi.getState().dark)

// Text is measured with canvas; re-measure once the web fonts are ready.
document.fonts?.ready.then(() => {
  clearMeasureCache()
  if (useBoard.getState().boardId) relayoutAll()
  useBoard.setState((s) => ({ fontEpoch: s.fontEpoch + 1 }))
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
