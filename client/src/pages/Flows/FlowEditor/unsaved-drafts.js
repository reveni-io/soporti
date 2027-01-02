const draftsLeftUnsaved = new Map()

export function keepUnsavedDraft(flowId, draft, basedOn) {
  draftsLeftUnsaved.set(flowId, { draft, basedOn })
}

export function isUnsavedDraftKept(flowId) {
  return draftsLeftUnsaved.has(flowId)
}

export function forgetUnsavedDraft(flowId) {
  draftsLeftUnsaved.delete(flowId)
}

export function restoreUnsavedDraft(flow) {
  const kept = draftsLeftUnsaved.get(flow.id)

  if (!kept) return null
  if (kept.basedOn === flow.savedAt) return kept.draft

  forgetUnsavedDraft(flow.id)

  return null
}
