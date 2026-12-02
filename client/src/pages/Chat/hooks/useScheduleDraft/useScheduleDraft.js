import { isDraftChanged } from '../../SchedulesView/schedule-draft.js'

export function useScheduleDraft(drafts, key, saved) {
  const stored = drafts.drafts[key]

  function update(patch) {
    const next = { ...(stored ?? saved), ...patch }

    if (isDraftChanged(next, saved)) drafts.setDraft(key, next)
    else drafts.clearDraft(key)
  }

  function discard() {
    drafts.clearDraft(key)
  }

  return { draft: stored ?? saved, isDirty: Boolean(stored), update, discard }
}
