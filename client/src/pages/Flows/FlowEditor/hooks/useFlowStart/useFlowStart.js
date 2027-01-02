import { useState } from 'react'
import { restoreUnsavedDraft } from '../../unsaved-drafts.js'

export function useFlowStart(flow) {
  const [kept] = useState(() => restoreUnsavedDraft(flow))
  const start = kept ?? flow

  return { name: start.name, graph: start.graph, isUnsaved: Boolean(kept) }
}
