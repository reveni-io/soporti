import { describe, it, expect } from 'vitest'
import { dataFor, fieldsOf, initialValues } from './block-fields.js'

const TICKET = { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} }
const DRAFT = { id: 'b', type: 'agent', ref: 'draft', values: { outputs: ['reply'] } }
const REVIEW = { id: 'c', type: 'agent', ref: 'review', values: { outputs: ['verdict'] } }
const HOLDS = { id: 'd', type: 'condition', ref: 'holds', values: {} }
const SIDE = { id: 'e', type: 'slack_message', ref: 'slack', values: {} }

describe('dataFor', () => {
  const graph = {
    blocks: [TICKET, DRAFT, REVIEW, HOLDS, SIDE],
    lines: [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
      { from: 'c', port: 'out', to: 'd', max: null },
      { from: 'd', port: 'no', to: 'b', max: 2 },
      { from: 'a', port: 'out', to: 'e', max: null },
    ],
  }

  it('offers what the blocks before it give', () => {
    expect(dataFor(HOLDS, graph)).toEqual([
      '@ticket.id',
      '@ticket.url',
      '@ticket.subject',
      '@ticket.customer',
      '@ticket.body',
      '@draft.reply',
      '@review.verdict',
    ])
  })

  it('offers what comes back along a line that goes back, but never its own fields', () => {
    expect(dataFor(DRAFT, graph)).toContain('@review.verdict')
    expect(dataFor(DRAFT, graph)).not.toContain('@draft.reply')
    expect(dataFor(SIDE, graph)).toHaveLength(5)
  })

  it('names what each kind of block gives', () => {
    const types = [
      'gmail_emails',
      'schedule',
      'question',
      'approval',
      'wait',
      'slack_message',
      'zendesk_note',
      'gmail_reply',
      'shortcut_story',
      'guard',
      'bot',
      'agent',
    ]
    const chain = types.map((type, index) => ({ id: `n${index}`, type, ref: type, values: {} }))
    const lines = chain
      .slice(1)
      .map((block, index) => ({ from: chain[index].id, port: 'out', to: block.id, max: null }))

    expect(dataFor(chain.at(-1), { blocks: chain, lines })).toEqual([
      '@gmail_emails.id',
      '@gmail_emails.url',
      '@gmail_emails.subject',
      '@gmail_emails.from',
      '@gmail_emails.body',
      '@schedule.at',
      '@schedule.since',
      '@question.answer',
      '@approval.text',
      '@slack_message.link',
      '@zendesk_note.link',
      '@gmail_reply.link',
      '@shortcut_story.id',
      '@shortcut_story.link',
      '@guard.warnings',
      '@bot.answer',
    ])
  })

  it('offers nothing to the block that starts the flow', () => {
    expect(dataFor(TICKET, graph)).toEqual([])
  })
})

describe('fieldsOf', () => {
  it('lists what a person answers and how long the flow waits', () => {
    expect(fieldsOf('approval').map(field => field.label)).toEqual(['Who answers', 'What they see', 'Wait for'])
    expect(fieldsOf('question').map(field => field.label)).toEqual(['Who answers', 'Question', 'Wait for'])
  })
})

describe('initialValues', () => {
  it('starts a schedule in the time zone of the browser, and other blocks empty', () => {
    expect(initialValues('schedule')).toEqual({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
    expect(initialValues('agent')).toEqual({})
    expect(initialValues('wait')).toEqual({ time: 'day' })
  })
})
