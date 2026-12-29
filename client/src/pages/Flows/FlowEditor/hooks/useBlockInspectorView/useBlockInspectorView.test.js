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
    expect(result.current.about['@ticket.body']).toBe('the last message of the customer')
    expect(result.current.about['@triage.urgency']).toBe('what “Triage” gives back as urgency')
    expect(result.current.lines.back).toEqual({ from: 'c', port: 'no', to: 'b', max: 2 })
    expect(result.current.lines.ports.map(port => port.id)).toEqual(['yes', 'no'])
  })

  it('gives nothing when no block is picked', () => {
    const { result } = renderHook(() => useBlockInspectorView(null, GRAPH))

    expect(result.current).toEqual({ data: [], about: {}, lines: null })
  })
})
