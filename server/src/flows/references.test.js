import { describe, it, expect } from 'vitest'
import { fillReferences } from './references.js'

const CONTEXT = { refs: ['ticket', 'review'], outputs: { ticket: { id: '48213', customer: 'Marta' } } }

describe('fillReferences', () => {
  it('puts the value of each field where it is named', () => {
    expect(fillReferences('Urgent ticket from @ticket.customer (#@ticket.id)', CONTEXT)).toBe(
      'Urgent ticket from Marta (#48213)'
    )
  })

  it('leaves a field of a block that has not run yet empty', () => {
    expect(fillReferences('Fix this: @review.problems', CONTEXT)).toBe('Fix this: ')
  })

  it('leaves alone what is not a block of the flow, like an email address', () => {
    expect(fillReferences('Ask @legal.team or write to help@reveni.io', CONTEXT)).toBe(
      'Ask @legal.team or write to help@reveni.io'
    )
  })
})
