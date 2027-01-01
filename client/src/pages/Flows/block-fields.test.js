import { describe, it, expect } from 'vitest'
import { dataBefore, dataFor, describeData, fieldsOf, initialValues, toggleSource } from './block-fields.js'

const NOTION = 'integration:notion'
const ZENDESK = 'integration:zendesk'
const SENTRY = 'integration:sentry'

describe('dataFor', () => {
  it('offers what the blocks before it give', () => {
    const holds = { id: 'd', type: 'condition', ref: 'holds', values: {} }
    const graph = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'agent', ref: 'draft', values: { outputs: ['reply'] } },
        { id: 'c', type: 'agent', ref: 'review', values: { outputs: ['verdict'] } },
        holds,
        { id: 'e', type: 'slack_message', ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'c', max: null },
        { from: 'c', port: 'out', to: 'd', max: null },
        { from: 'd', port: 'no', to: 'b', max: 2 },
        { from: 'a', port: 'out', to: 'e', max: null },
      ],
    }

    expect(dataFor(holds, graph)).toEqual([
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
    const draft = { id: 'b', type: 'agent', ref: 'draft', values: { outputs: ['reply'] } }
    const side = { id: 'e', type: 'slack_message', ref: 'slack', values: {} }
    const graph = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        draft,
        { id: 'c', type: 'agent', ref: 'review', values: { outputs: ['verdict'] } },
        { id: 'd', type: 'condition', ref: 'holds', values: {} },
        side,
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'c', max: null },
        { from: 'c', port: 'out', to: 'd', max: null },
        { from: 'd', port: 'no', to: 'b', max: 2 },
        { from: 'a', port: 'out', to: 'e', max: null },
      ],
    }

    expect(dataFor(draft, graph)).toContain('@review.verdict')
    expect(dataFor(draft, graph)).not.toContain('@draft.reply')
    expect(dataFor(side, graph)).toHaveLength(5)
  })

  it('offers what comes back along a line that goes back to a block only another such line brings in', () => {
    const holds = { id: 'x', type: 'condition', ref: 'holds', values: {} }
    const graph = {
      blocks: [
        { id: 'a', type: 'agent', ref: 'first', values: { outputs: ['topic'] } },
        { id: 'b', type: 'agent', ref: 'draft', values: { outputs: ['reply'] } },
        holds,
        { id: 'c', type: 'agent', ref: 'review', values: { outputs: ['verdict'] } },
        { id: 'd', type: 'agent', ref: 'check', values: { outputs: ['note'] } },
        { id: 'e', type: 'agent', ref: 'retry', values: { outputs: ['reason'] } },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'x', max: null },
        { from: 'c', port: 'out', to: 'a', max: 2 },
        { from: 'd', port: 'out', to: 'c', max: null },
        { from: 'e', port: 'out', to: 'd', max: 2 },
      ],
    }

    expect(dataFor(holds, graph)).toEqual([
      '@first.topic',
      '@draft.reply',
      '@review.verdict',
      '@check.note',
      '@retry.reason',
    ])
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
      'gmail_label',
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
      '@gmail_label.link',
      '@shortcut_story.id',
      '@shortcut_story.link',
      '@guard.warnings',
      '@bot.answer',
    ])
  })

  it('offers nothing to the block that starts the flow', () => {
    const ticket = { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} }
    const graph = {
      blocks: [ticket, { id: 'b', type: 'agent', ref: 'draft', values: { outputs: ['reply'] } }],
      lines: [{ from: 'a', port: 'out', to: 'b', max: null }],
    }

    expect(dataFor(ticket, graph)).toEqual([])
  })
})

describe('fieldsOf', () => {
  it('lists what a person answers and how long the flow waits', () => {
    expect(fieldsOf('approval').map(field => field.label)).toEqual(['Who answers', 'What they see', 'Wait for'])
    expect(fieldsOf('question').map(field => field.label)).toEqual(['Who answers', 'Question', 'Wait for'])
  })

  it('leaves what an agent reads and gives back to the advanced options', () => {
    expect(
      fieldsOf('agent')
        .filter(field => field.isAdvanced)
        .map(field => field.label)
    ).toEqual(['Can read', 'Gives back'])
  })

  it('asks for the team of a new story, and for the story of a comment instead', () => {
    const fields = fieldsOf('shortcut_story')

    expect(fields.filter(field => field.shown?.({ how: 'bug' }) ?? true).map(field => field.label)).toEqual([
      'What to do',
      'Team',
      'Text',
    ])
    expect(fields.filter(field => field.shown?.({ how: 'comment' }) ?? true).map(field => field.label)).toEqual([
      'What to do',
      'Story',
      'Text',
    ])
  })

  it('saves a draft or sends the Gmail reply, under the values the server takes', () => {
    const [how] = fieldsOf('gmail_reply')

    expect(how.options).toEqual([
      { value: 'draft', name: 'Save a draft' },
      { value: 'send', name: 'Send it' },
    ])
  })
})

describe('initialValues', () => {
  it('starts a schedule in the time zone of the browser, and other blocks empty', () => {
    expect(initialValues('schedule')).toEqual({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
    expect(initialValues('wait')).toEqual({ time: 'day' })
    expect(initialValues('condition')).toEqual({})
  })

  it('starts an agent that gives back an answer, with the field it is given in its prompt', () => {
    expect(initialValues('agent')).toEqual({ prompt: '', outputs: ['answer'] })
    expect(initialValues('agent', '@ticket.body')).toEqual({ prompt: '@ticket.body', outputs: ['answer'] })
  })
})

describe('dataBefore', () => {
  it('names the main field a block gives, or that of the blocks before it when it gives none', () => {
    const holds = { id: 'd', type: 'condition', ref: 'holds', values: {} }
    const graph = {
      blocks: [
        { id: 's', type: 'schedule', ref: 'run', values: {} },
        { id: 'b', type: 'agent', ref: 'draft', values: { outputs: ['reply'] } },
        holds,
      ],
      lines: [
        { from: 's', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'd', max: null },
      ],
    }

    expect(dataBefore('s', graph)).toBe('@run.since')
    expect(dataBefore('d', graph)).toBe('@draft.reply')
    expect(dataBefore('d', { blocks: [holds], lines: [] })).toBe('')
  })
})

describe('describeData', () => {
  it('says what a field holds, in words for the fixed ones and by its name for those of an agent', () => {
    const blocks = [
      { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
      { id: 'b', type: 'agent', ref: 'draft', title: 'Draft', values: { outputs: ['reply'] } },
      { id: 'c', type: 'schedule', ref: 'morning', values: {} },
    ]

    expect(describeData('@ticket.body', blocks)).toBe('the message of the customer that started the run')
    expect(describeData('@morning.since', blocks)).toBe(
      'when the scheduled run before started, or when the flow was turned on or its start changed; empty in a test or a run by hand'
    )
    expect(describeData('@draft.reply', blocks)).toBe('what “Draft” gives back as reply')
    expect(describeData('@gone.text', blocks)).toBe('')
  })
})

describe('toggleSource', () => {
  it('turns a source off or on, and saves every source picked as no limit', () => {
    const allSources = [NOTION, ZENDESK, SENTRY]

    expect(toggleSource(allSources, { source: SENTRY, allSources })).toEqual([NOTION, ZENDESK])
    expect(
      toggleSource([NOTION, ZENDESK], {
        source: SENTRY,
        allSources,
      })
    ).toEqual([])
  })

  it('keeps at least one source on', () => {
    const allSources = [NOTION, ZENDESK, SENTRY]

    expect(toggleSource([NOTION], { source: NOTION, allSources })).toBeNull()
  })

  it('keeps a saved source that is not a choice, and never takes it as every source', () => {
    const choices = [NOTION, SENTRY]
    const saved = [NOTION, 'integration:gone', SENTRY]

    expect(toggleSource(saved, { source: NOTION, allSources: choices })).toEqual(['integration:gone', SENTRY])
    expect(toggleSource(['owner/repo'], { source: NOTION, allSources: choices })).toEqual(['owner/repo', NOTION])
  })
})
