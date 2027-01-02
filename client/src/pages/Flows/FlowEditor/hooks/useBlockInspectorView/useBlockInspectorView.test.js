import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useBlockInspectorView } from './useBlockInspectorView.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../../constants.js'

describe('useBlockInspectorView', () => {
  it('gives what the earlier blocks hand over, what each field holds and where the block goes', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket', values: {} }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', values: { outputs: ['urgency'] } }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }
    const graph = {
      blocks: [start, agent, check],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }

    const { result } = renderHook(() => useBlockInspectorView(check, graph))

    expect(result.current.data).toEqual([
      '@ticket.id',
      '@ticket.url',
      '@ticket.subject',
      '@ticket.customer',
      '@ticket.body',
      '@triage.urgency',
    ])
    expect(result.current.about['@ticket.body']).toBe('the message of the customer that started the run')
    expect(result.current.about['@triage.urgency']).toBe('what “Triage” gives back as urgency')
    expect(result.current.lines.back).toEqual({ from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 })
    expect(result.current.lines.ports.map(port => port.id)).toEqual([FLOW_YES_PORT, FLOW_NO_PORT])
  })

  it('words where each way out goes, what is left to connect and what happens once the tries run out', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket', values: {} }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', values: { outputs: ['urgency'] } }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }
    const graph = {
      blocks: [start, agent, check],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }

    const { result } = renderHook(() => useBlockInspectorView(check, graph))

    const [yes, no] = result.current.lines.ports

    expect(yes.leaving).toEqual([])
    expect(yes.rest).toBe('Yes: the flow ends here')
    expect(yes.connectLabel).toBe('Connect Yes to another block')
    expect(no.leaving.map(leaving => leaving.text)).toEqual(['No: Triage (back, up to 2 times)'])
    expect(no.rest).toBe('No: another at the same time')
    expect(result.current.lines.spent.rest).toBe('After 2: the run stops and tells you')
  })

  it('words a block with one way out without naming it', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket', values: {} }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', values: { outputs: ['urgency'] } }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }
    const graph = {
      blocks: [start, agent, check],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }

    const { result } = renderHook(() => useBlockInspectorView(agent, graph))

    const [out] = result.current.lines.ports

    expect(out.leaving.map(leaving => leaving.text)).toEqual(['Is it urgent?'])
    expect(out.rest).toBe('another at the same time')
    expect(out.connectLabel).toBe('Connect to another block')
    expect(result.current.lines.spent).toBeNull()
  })

  it('puts the fields an agent seldom needs apart from the ones it always does', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket', values: {} }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', values: { outputs: ['urgency'] } }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }
    const graph = {
      blocks: [start, agent, check],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }

    const { result } = renderHook(() => useBlockInspectorView(agent, graph))

    expect(result.current.basic.map(field => field.key)).toEqual(['prompt'])
    expect(result.current.advanced.map(field => field.key)).toEqual(['sources', 'outputs'])
  })

  it('gives nothing when no block is picked', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket', values: {} }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', values: { outputs: ['urgency'] } }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }
    const graph = {
      blocks: [start, agent, check],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }

    const { result } = renderHook(() => useBlockInspectorView(null, graph))

    expect(result.current).toEqual({ data: [], about: {}, lines: null, basic: [], advanced: [] })
  })
})
