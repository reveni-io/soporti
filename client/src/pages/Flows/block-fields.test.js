import { describe, it, expect } from 'vitest'
import { dataBefore, dataFor, describeData, fieldsOf, initialValues, toggleSource } from './block-fields.js'
import {
  BROWSER_TIMEZONE,
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_BOT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_GMAIL_DRAFT,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_SEND,
  FLOW_GUARD_BLOCK,
  FLOW_INTEGRATION_PREFIX,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_QUESTION_BLOCK,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_BUG,
  FLOW_SHORTCUT_COMMENT,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_TIME_DAY,
  FLOW_WAIT_BLOCK,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../constants.js'

const NOTION = `${FLOW_INTEGRATION_PREFIX}notion`
const ZENDESK = `${FLOW_INTEGRATION_PREFIX}zendesk`
const SENTRY = `${FLOW_INTEGRATION_PREFIX}sentry`
const GONE = `${FLOW_INTEGRATION_PREFIX}gone`

describe('dataFor', () => {
  it('offers what the blocks before it give', () => {
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, ref: 'holds', values: {} }
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: { outputs: ['reply'] } },
        { id: 'c', type: FLOW_AGENT_BLOCK, ref: 'review', values: { outputs: ['verdict'] } },
        holds,
        { id: 'e', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
        { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
        { from: 'a', port: FLOW_OUT_PORT, to: 'e', max: null },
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
    const draft = { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: { outputs: ['reply'] } }
    const side = { id: 'e', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} }
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        draft,
        { id: 'c', type: FLOW_AGENT_BLOCK, ref: 'review', values: { outputs: ['verdict'] } },
        { id: 'd', type: FLOW_CONDITION_BLOCK, ref: 'holds', values: {} },
        side,
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
        { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
        { from: 'a', port: FLOW_OUT_PORT, to: 'e', max: null },
      ],
    }

    expect(dataFor(draft, graph)).toContain('@review.verdict')
    expect(dataFor(draft, graph)).not.toContain('@draft.reply')
    expect(dataFor(side, graph)).toHaveLength(5)
  })

  it('offers what comes back along a line that goes back to a block only another such line brings in', () => {
    const holds = { id: 'x', type: FLOW_CONDITION_BLOCK, ref: 'holds', values: {} }
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_AGENT_BLOCK, ref: 'first', values: { outputs: ['topic'] } },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: { outputs: ['reply'] } },
        holds,
        { id: 'c', type: FLOW_AGENT_BLOCK, ref: 'review', values: { outputs: ['verdict'] } },
        { id: 'd', type: FLOW_AGENT_BLOCK, ref: 'check', values: { outputs: ['note'] } },
        { id: 'e', type: FLOW_AGENT_BLOCK, ref: 'retry', values: { outputs: ['reason'] } },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'x', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'a', max: 2 },
        { from: 'd', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'e', port: FLOW_OUT_PORT, to: 'd', max: 2 },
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
      FLOW_GMAIL_EMAILS_BLOCK,
      FLOW_SCHEDULE_BLOCK,
      FLOW_QUESTION_BLOCK,
      FLOW_APPROVAL_BLOCK,
      FLOW_WAIT_BLOCK,
      FLOW_SLACK_MESSAGE_BLOCK,
      FLOW_ZENDESK_NOTE_BLOCK,
      FLOW_GMAIL_REPLY_BLOCK,
      FLOW_GMAIL_LABEL_BLOCK,
      FLOW_SHORTCUT_STORY_BLOCK,
      FLOW_GUARD_BLOCK,
      FLOW_BOT_BLOCK,
      FLOW_AGENT_BLOCK,
    ]
    const chain = types.map((type, index) => ({ id: `n${index}`, type, ref: type, values: {} }))
    const lines = chain
      .slice(1)
      .map((block, index) => ({ from: chain[index].id, port: FLOW_OUT_PORT, to: block.id, max: null }))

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
    const ticket = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} }
    const graph = {
      blocks: [ticket, { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: { outputs: ['reply'] } }],
      lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }],
    }

    expect(dataFor(ticket, graph)).toEqual([])
  })
})

describe('fieldsOf', () => {
  it('lists what a person answers and how long the flow waits', () => {
    expect(fieldsOf(FLOW_APPROVAL_BLOCK).map(field => field.label)).toEqual([
      'Who answers',
      'What they see',
      'Wait for',
    ])
    expect(fieldsOf(FLOW_QUESTION_BLOCK).map(field => field.label)).toEqual(['Who answers', 'Question', 'Wait for'])
  })

  it('leaves what an agent reads and gives back to the advanced options', () => {
    expect(
      fieldsOf(FLOW_AGENT_BLOCK)
        .filter(field => field.isAdvanced)
        .map(field => field.label)
    ).toEqual(['Can read', 'Gives back'])
  })

  it('asks for the team of a new story, and for the story of a comment instead', () => {
    const fields = fieldsOf(FLOW_SHORTCUT_STORY_BLOCK)

    expect(fields.filter(field => field.shown?.({ how: FLOW_SHORTCUT_BUG }) ?? true).map(field => field.label)).toEqual(
      ['What to do', 'Team', 'Text']
    )
    expect(
      fields.filter(field => field.shown?.({ how: FLOW_SHORTCUT_COMMENT }) ?? true).map(field => field.label)
    ).toEqual(['What to do', 'Story', 'Text'])
  })

  it('saves a draft or sends the Gmail reply, under the values the server takes', () => {
    const [how] = fieldsOf(FLOW_GMAIL_REPLY_BLOCK)

    expect(how.options).toEqual([
      { value: FLOW_GMAIL_DRAFT, name: 'Save a draft' },
      { value: FLOW_GMAIL_SEND, name: 'Send it' },
    ])
  })
})

describe('initialValues', () => {
  it('starts a schedule in the time zone of the browser, and other blocks empty', () => {
    expect(initialValues(FLOW_SCHEDULE_BLOCK)).toEqual({ timezone: BROWSER_TIMEZONE })
    expect(initialValues(FLOW_WAIT_BLOCK)).toEqual({ time: FLOW_TIME_DAY })
    expect(initialValues(FLOW_CONDITION_BLOCK)).toEqual({})
  })

  it('starts an agent that gives back an answer, with the field it is given in its prompt', () => {
    expect(initialValues(FLOW_AGENT_BLOCK)).toEqual({ prompt: '', outputs: ['answer'] })
    expect(initialValues(FLOW_AGENT_BLOCK, '@ticket.body')).toEqual({ prompt: '@ticket.body', outputs: ['answer'] })
  })
})

describe('dataBefore', () => {
  it('names the main field a block gives, or that of the blocks before it when it gives none', () => {
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, ref: 'holds', values: {} }
    const graph = {
      blocks: [
        { id: 's', type: FLOW_SCHEDULE_BLOCK, ref: 'run', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: { outputs: ['reply'] } },
        holds,
      ],
      lines: [
        { from: 's', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null },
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
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
      { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Draft', values: { outputs: ['reply'] } },
      { id: 'c', type: FLOW_SCHEDULE_BLOCK, ref: 'morning', values: {} },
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
    const saved = [NOTION, GONE, SENTRY]

    expect(toggleSource(saved, { source: NOTION, allSources: choices })).toEqual([GONE, SENTRY])
    expect(toggleSource(['owner/repo'], { source: NOTION, allSources: choices })).toEqual(['owner/repo', NOTION])
  })
})
