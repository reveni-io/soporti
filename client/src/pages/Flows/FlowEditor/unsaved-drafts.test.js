import { describe, it, expect } from 'vitest'
import { forgetUnsavedDraft, keepUnsavedDraft, restoreUnsavedDraft } from './unsaved-drafts.js'

const OPENED_AT = '2027-01-02T09:00:00.000Z'
const SAVED_ELSEWHERE_AT = '2027-01-02T09:05:00.000Z'

describe('unsaved-drafts', () => {
  it('keeps the draft of a flow until it is forgotten, apart from the drafts of other flows', () => {
    const draft = { name: 'Triage', graph: { blocks: [], lines: [] } }

    keepUnsavedDraft(3, draft)

    expect(restoreUnsavedDraft({ id: 3 })).toBe(draft)
    expect(restoreUnsavedDraft({ id: 4 })).toBeNull()

    forgetUnsavedDraft(3)

    expect(restoreUnsavedDraft({ id: 3 })).toBeNull()
  })

  it('gives back a kept draft only for the version of the flow it was made on, and forgets it otherwise', () => {
    const draft = { name: 'Triage', graph: { blocks: [], lines: [] } }

    keepUnsavedDraft(3, draft, OPENED_AT)

    expect(restoreUnsavedDraft({ id: 3, savedAt: OPENED_AT })).toBe(draft)
    expect(restoreUnsavedDraft({ id: 4, savedAt: OPENED_AT })).toBeNull()
    expect(restoreUnsavedDraft({ id: 3, savedAt: SAVED_ELSEWHERE_AT })).toBeNull()
    expect(restoreUnsavedDraft({ id: 3, savedAt: OPENED_AT })).toBeNull()
  })
})
