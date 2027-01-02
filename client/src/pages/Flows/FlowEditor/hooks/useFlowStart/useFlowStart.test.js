import { afterEach, describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { forgetUnsavedDraft, keepUnsavedDraft } from '../../unsaved-drafts.js'
import { useFlowStart } from './useFlowStart.js'

const OPENED_AT = '2027-01-02T09:00:00.000Z'
const SAVED_ELSEWHERE_AT = '2027-01-02T09:05:00.000Z'

describe('useFlowStart', () => {
  afterEach(() => {
    forgetUnsavedDraft(3)
  })

  it('starts from the draft kept when the last save failed, over the saved flow', () => {
    const flow = { id: 3, name: 'Urgent tickets', graph: { blocks: [], lines: [] } }
    const kept = { name: 'Urgent tickets to Slack', graph: { blocks: [{ id: 'b' }], lines: [] } }

    keepUnsavedDraft(3, kept)

    const { result } = renderHook(() => useFlowStart(flow))

    expect(result.current).toEqual({
      name: 'Urgent tickets to Slack',
      graph: kept.graph,
      isUnsaved: true,
      isDropped: false,
    })
  })

  it('starts from the saved flow when it was saved elsewhere after the draft was kept', () => {
    const flow = { id: 3, name: 'Urgent tickets', graph: { blocks: [], lines: [] }, savedAt: SAVED_ELSEWHERE_AT }
    const kept = { name: 'Urgent tickets to Slack', graph: { blocks: [{ id: 'b' }], lines: [] } }

    keepUnsavedDraft(3, kept, OPENED_AT)

    const { result } = renderHook(() => useFlowStart(flow))

    expect(result.current).toEqual({ name: 'Urgent tickets', graph: flow.graph, isUnsaved: false, isDropped: true })
  })

  it('starts from the saved flow when no draft was kept', () => {
    const flow = { id: 3, name: 'Urgent tickets', graph: { blocks: [], lines: [] } }

    const { result } = renderHook(() => useFlowStart(flow))

    expect(result.current).toEqual({ name: 'Urgent tickets', graph: flow.graph, isUnsaved: false, isDropped: false })
  })
})
