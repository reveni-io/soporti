import { useState } from 'react'
import { isUnsavedDraftKept, restoreUnsavedDraft } from '../../unsaved-drafts.js'

function startFrom(flow) {
  const wasKept = isUnsavedDraftKept(flow.id)
  const kept = restoreUnsavedDraft(flow)

  return { kept, isDropped: wasKept && !kept }
}

export function useFlowStart(flow) {
  const [{ kept, isDropped }] = useState(() => startFrom(flow))
  const start = kept ?? flow

  return { name: start.name, graph: start.graph, isUnsaved: Boolean(kept), isDropped }
}
