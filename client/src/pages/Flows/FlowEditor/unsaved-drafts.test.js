import { describe, it, expect } from 'vitest'
import { findUnsavedDraft, forgetUnsavedDraft, keepUnsavedDraft } from './unsaved-drafts.js'

describe('unsaved-drafts', () => {
  it('keeps the draft of a flow until it is forgotten, apart from the drafts of other flows', () => {
    const draft = { name: 'Triage', graph: { blocks: [], lines: [] } }

    keepUnsavedDraft(3, draft)

    expect(findUnsavedDraft(3)).toBe(draft)
    expect(findUnsavedDraft(4)).toBeNull()

    forgetUnsavedDraft(3)

    expect(findUnsavedDraft(3)).toBeNull()
  })
})
