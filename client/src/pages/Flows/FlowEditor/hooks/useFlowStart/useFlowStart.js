import { useState } from 'react'
import { findUnsavedDraft } from '../../unsaved-drafts.js'

export function useFlowStart(flow) {
  const [kept] = useState(() => findUnsavedDraft(flow.id))
  const start = kept ?? flow

  return { name: start.name, graph: start.graph, isUnsaved: Boolean(kept) }
}
