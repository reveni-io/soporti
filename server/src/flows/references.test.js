import { describe, it, expect } from 'vitest'
import { fillReferences, listReferences, usesReferences } from './references.js'

describe('fillReferences', () => {
  it('puts the value of each field where it is named', () => {
    const context = { refs: ['ticket', 'review'], outputs: { ticket: { id: '48213', customer: 'Marta' } } }

    expect(fillReferences('Urgent ticket from @ticket.customer (#@ticket.id)', context)).toBe(
      'Urgent ticket from Marta (#48213)'
    )
  })

  it('leaves a field of a block that has not run yet empty', () => {
    const context = { refs: ['ticket', 'review'], outputs: { ticket: { id: '48213', customer: 'Marta' } } }

    expect(fillReferences('Fix this: @review.problems', context)).toBe('Fix this: ')
  })

  it('leaves alone what is not a block of the flow, like an email address', () => {
    const context = { refs: ['ticket', 'review'], outputs: { ticket: { id: '48213', customer: 'Marta' } } }

    expect(fillReferences('Ask @legal.team or write to help@example.com', context)).toBe(
      'Ask @legal.team or write to help@example.com'
    )
  })
})

describe('usesReferences', () => {
  it('says whether a text inserts what an earlier block gave', () => {
    expect(usesReferences('Hi @email.from, thanks')).toBe(true)
    expect(usesReferences('Write to help@acme.test')).toBe(false)
    expect(usesReferences('We got your email.')).toBe(false)
  })
})

describe('listReferences', () => {
  it('needs a dot between the block and the field', () => {
    expect(listReferences('@draftxreply and @draft.reply')).toEqual([{ ref: 'draft', field: 'reply' }])
  })

  it('names each block and field a text takes, and not an email address', () => {
    expect(listReferences('Hi @email.from, @draft.reply @draft.tone. Write to help@example.com')).toEqual([
      { ref: 'email', field: 'from' },
      { ref: 'draft', field: 'reply' },
      { ref: 'draft', field: 'tone' },
    ])
  })
})
