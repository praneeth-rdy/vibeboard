import { db, docTimes, type SyncedBoard } from '../persistence/db'
import { planPush, type PushItem } from './merge'

/**
 * Everything this account doesn't have yet, read from IndexedDB: boards and deletes newer than the
 * `synced` table records. It doesn't depend on change events, so edits made while the engine wasn't
 * loaded (offline start, signed-out edits on an account's board) are pushed when it starts.
 */
export async function pendingPushes(userId: string): Promise<{ items: PushItem[]; synced: Map<string, SyncedBoard> }> {
  const [boards, times, tombstones, syncedRows] = await Promise.all([db.boards.toArray(), docTimes(), db.tombstones.toArray(), db.synced.toArray()])
  const synced = new Map(syncedRows.map((s) => [s.id, s]))
  return { items: planPush(boards, times, tombstones, synced, userId), synced }
}
