import { describe, it, expect } from 'vitest'
import { ROUTES } from '../../router/constants.js'
import { describeStart, flowAskPath, flowPath, flowRunPath } from './block-catalog.js'

function graphWith(block) {
  return { blocks: [{ id: 'b', type: 'agent', values: {} }, block], lines: [] }
}

describe('describeStart', () => {
  it('names the Zendesk view a flow starts from', () => {
    const start = { id: 'a', type: 'zendesk_tickets', values: { view: { id: '1', title: 'Support inbox' } } }

    expect(describeStart(graphWith(start))).toBe('Zendesk, Support inbox')
    expect(describeStart(graphWith({ ...start, values: {} }))).toBe('Zendesk, no view yet')
  })

  it('says when a scheduled flow runs', () => {
    const start = { id: 'a', type: 'schedule', values: { repeats: 'weekdays', at: '09:00' } }

    expect(describeStart(graphWith(start))).toBe('Weekdays at 09:00')
    expect(describeStart(graphWith({ ...start, values: undefined }))).toBe('Every hour at --:--')
  })

  it('names the Gmail search a flow starts from', () => {
    const start = { id: 'a', type: 'gmail_emails', values: { query: 'label:legal' } }

    expect(describeStart(graphWith(start))).toBe('Gmail, label:legal')
    expect(describeStart(graphWith({ ...start, values: {} }))).toBe('Gmail, no search yet')
  })

  it('says when nothing starts the flow yet', () => {
    expect(describeStart({ blocks: [], lines: [] })).toBe('Nothing yet')
  })
})

describe('flowPath', () => {
  it('builds the link to a flow', () => {
    expect(flowPath(3)).toBe(ROUTES.FLOW.replace(':flowId', '3'))
  })
})

describe('flowAskPath', () => {
  it('builds the link to an ask', () => {
    expect(flowAskPath(5)).toBe(ROUTES.FLOW_ASK.replace(':askId', '5'))
  })
})

describe('flowRunPath', () => {
  it('builds the link to a run of a flow', () => {
    expect(flowRunPath(3, 11)).toBe(`${ROUTES.FLOW_RUNS.replace(':flowId', '3')}?run=11`)
  })
})
