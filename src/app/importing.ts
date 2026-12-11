import type { El, Pt } from '../model/types'
import { getState } from '../model/store'
import { placeElements, zoomToSelection } from '../model/commands'
import { importFile, importText, type ImportResult } from '../io/import'
import { toast } from '../ui/Toast'
import { withActivity } from '../ui/Activity'

function addToBoard(res: ImportResult, at?: Pt, source = 'That file') {
  const els: El[] = res.elements
  if (!els.length) {
    toast(`${source} has nothing to import.`, 'error')
    return false
  }
  placeElements(els, at)
  getState().addElements(els)
  if (!at) zoomToSelection()
  const dropped = res.kind === 'doc' && res.dropped ? ` (${res.dropped} invalid skipped)` : ''
  toast(`Imported ${els.length} element${els.length === 1 ? '' : 's'}${dropped}`, 'success')
  return true
}

/** Import a file's contents into the open board. */
export async function importIntoBoard(file: File, at?: Pt) {
  try {
    return addToBoard(await withActivity(`Importing ${file.name}`, () => importFile(file)), at, `"${file.name}"`)
  } catch (e) {
    toast(`Couldn't read "${file.name}". ${(e as Error).message}`, 'error')
    return false
  }
}

/** Import pasted text (JSON / XML / Mermaid). Returns false if the text isn't an importable format. */
export async function importTextIntoBoard(text: string, at?: Pt) {
  try {
    const res = await importText(text)
    if (!res) return false
    return addToBoard(res, at, 'The pasted text')
  } catch (e) {
    toast(`Couldn't read the pasted text. ${(e as Error).message}`, 'error')
    return true
  }
}
