/**
 * Tiny change feed for local board edits. persistence/db emits after every write that should sync;
 * the sync engine (loaded only for signed-in people) is the only listener. Signed out, nothing listens.
 */
type Listener = (boardId: string) => void
const listeners = new Set<Listener>()

export function onLocalChange(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function emitLocalChange(boardId: string) {
  for (const fn of listeners) fn(boardId)
}
