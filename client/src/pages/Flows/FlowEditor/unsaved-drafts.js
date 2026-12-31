const draftsLeftUnsaved = new Map()

export function keepUnsavedDraft(flowId, draft) {
  draftsLeftUnsaved.set(flowId, draft)
}

export function findUnsavedDraft(flowId) {
  return draftsLeftUnsaved.get(flowId) ?? null
}

export function forgetUnsavedDraft(flowId) {
  draftsLeftUnsaved.delete(flowId)
}
