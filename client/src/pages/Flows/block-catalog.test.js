import { describe, it, expect } from 'vitest'
import { FLOW_ASK_ID_PARAM, FLOW_ID_PARAM, ROUTES } from '../../router/constants.js'
import { blockTypesOfKind, describeStart, flowAskPath, flowPath, flowRunPath, paletteKinds } from './block-catalog.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_DECIDE_KIND,
  FLOW_DO_KIND,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_PAUSE_KIND,
  FLOW_RUN_PARAM,
  FLOW_SCHEDULE_BLOCK,
  FLOW_START_KIND,
  FLOW_THINK_KIND,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_WEEKDAYS,
} from '../../constants.js'

describe('describeStart', () => {
  it('names the Zendesk view a flow starts from', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }

    expect(describeStart({ blocks: [{ id: 'b', type: FLOW_AGENT_BLOCK, values: {} }, start], lines: [] })).toBe(
      'Zendesk, Support inbox'
    )
    expect(
      describeStart({
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, values: {} },
          { ...start, values: {} },
        ],
        lines: [],
      })
    ).toBe('Zendesk, no view yet')
  })

  it('says when a scheduled flow runs', () => {
    const start = { id: 'a', type: FLOW_SCHEDULE_BLOCK, values: { repeats: SCHEDULE_WEEKDAYS, at: '09:00' } }

    expect(describeStart({ blocks: [{ id: 'b', type: FLOW_AGENT_BLOCK, values: {} }, start], lines: [] })).toBe(
      'Weekdays at 09:00'
    )
    expect(
      describeStart({
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, values: {} },
          { ...start, values: undefined },
        ],
        lines: [],
      })
    ).toBe('Every hour at --:--')
  })

  it('names the Gmail search a flow starts from', () => {
    const start = { id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK, values: { query: 'label:legal' } }

    expect(describeStart({ blocks: [{ id: 'b', type: FLOW_AGENT_BLOCK, values: {} }, start], lines: [] })).toBe(
      'Gmail, label:legal'
    )
    expect(
      describeStart({
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, values: {} },
          { ...start, values: {} },
        ],
        lines: [],
      })
    ).toBe('Gmail, no search yet')
  })

  it('says when nothing starts the flow yet', () => {
    expect(describeStart({ blocks: [], lines: [] })).toBe('Nothing yet')
  })
})

describe('flowPath', () => {
  it('builds the link to a flow', () => {
    expect(flowPath(3)).toBe(ROUTES.FLOW.replace(FLOW_ID_PARAM, '3'))
  })
})

describe('flowAskPath', () => {
  it('builds the link to an ask', () => {
    expect(flowAskPath(5)).toBe(ROUTES.FLOW_ASK.replace(FLOW_ASK_ID_PARAM, '5'))
  })
})

describe('flowRunPath', () => {
  it('builds the link to a run of a flow', () => {
    expect(flowRunPath(3, 11)).toBe(`${ROUTES.FLOW_RUNS.replace(FLOW_ID_PARAM, '3')}?${FLOW_RUN_PARAM}=11`)
  })
})

describe('paletteKinds', () => {
  it('offers every kind of block, and hides the starts when picking what comes next', () => {
    expect(paletteKinds(false).map(group => group.kind)).toEqual([
      FLOW_START_KIND,
      FLOW_THINK_KIND,
      FLOW_DECIDE_KIND,
      FLOW_PAUSE_KIND,
      FLOW_DO_KIND,
    ])
    expect(paletteKinds(true).map(group => group.kind)).toEqual([
      FLOW_THINK_KIND,
      FLOW_DECIDE_KIND,
      FLOW_PAUSE_KIND,
      FLOW_DO_KIND,
    ])
  })
})

describe('blockTypesOfKind', () => {
  it('lists the blocks of one kind with their definitions', () => {
    const decides = blockTypesOfKind(FLOW_DECIDE_KIND)

    expect(blockTypesOfKind(FLOW_START_KIND).map(([type]) => type)).toEqual([
      FLOW_ZENDESK_TICKETS_BLOCK,
      FLOW_GMAIL_EMAILS_BLOCK,
      FLOW_SCHEDULE_BLOCK,
    ])
    expect(decides.map(([type]) => type)).toEqual([FLOW_CONDITION_BLOCK, FLOW_GUARD_BLOCK])
    expect(decides.map(([, definition]) => definition.name)).toEqual(['If / else', 'Guard'])
  })
})
