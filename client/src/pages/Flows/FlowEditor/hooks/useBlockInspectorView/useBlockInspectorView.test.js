import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useBlockInspectorView } from './useBlockInspectorView.js'

const START = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', values: {} }
const AGENT = { id: 'b', type: 'agent', title: 'Triage', ref: 'triage', values: { outputs: ['urgency'] } }
const CHECK = { id: 'c', type: 'condition', title: 'Is it urgent?', ref: 'check', values: {} }
const GRAPH = {
  blocks: [START, AGENT, CHECK],
  lines: [
    { from: 'a', port: 'out', to: 'b', max: null },
    { from: 'b', port: 'out', to: 'c', max: null },
    { from: 'c', port: 'no', to: 'b', max: 2 },
  ],
}

describe('useBlockInspectorView', () => {
  it('gives what the earlier blocks hand over, what each field holds and where the block goes', () => {
    const { result } = renderHook(() => useBlockInspectorView(CHECK, GRAPH))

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
    expect(result.current.lines.back).toEqual({ from: 'c', port: 'no', to: 'b', max: 2 })
    expect(result.current.lines.ports.map(port => port.id)).toEqual(['yes', 'no'])
  })

  it('words where each way out goes, what is left to connect and what happens once the tries run out', () => {
    const { result } = renderHook(() => useBlockInspectorView(CHECK, GRAPH))
    const [yes, no] = result.current.lines.ports

    expect(yes.leaving).toEqual([])
    expect(yes.rest).toBe('Yes: the flow ends here')
    expect(yes.connectLabel).toBe('Connect Yes to another block')
    expect(no.leaving.map(leaving => leaving.text)).toEqual(['No: Triage (back, up to 2 times)'])
    expect(no.rest).toBe('No: another at the same time')
    expect(result.current.lines.spent.rest).toBe('After 2: the run stops and tells you')
  })

  it('words a block with one way out without naming it', () => {
    const { result } = renderHook(() => useBlockInspectorView(AGENT, GRAPH))
    const [out] = result.current.lines.ports

    expect(out.leaving.map(leaving => leaving.text)).toEqual(['Is it urgent?'])
    expect(out.rest).toBe('another at the same time')
    expect(out.connectLabel).toBe('Connect to another block')
    expect(result.current.lines.spent).toBeNull()
  })

  it('puts the fields an agent seldom needs apart from the ones it always does', () => {
    const { result } = renderHook(() => useBlockInspectorView(AGENT, GRAPH))

    expect(result.current.basic.map(field => field.key)).toEqual(['prompt'])
    expect(result.current.advanced.map(field => field.key)).toEqual(['sources', 'outputs'])
  })

  it('gives nothing when no block is picked', () => {
    const { result } = renderHook(() => useBlockInspectorView(null, GRAPH))

    expect(result.current).toEqual({ data: [], about: {}, lines: null, basic: [], advanced: [] })
  })
})
