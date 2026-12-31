import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/schedule-input-items.js', () => ({
  findGivenUpKeys: vi.fn(),
  finishItems: vi.fn(),
  settleTemporaryFailures: vi.fn(),
}))
vi.mock('../llm/model.js', () => ({ cacheBreakpoint: vi.fn() }))
vi.mock('./input-items.js', () => ({ describeInputItem: vi.fn() }))

const { findGivenUpKeys, finishItems, settleTemporaryFailures } = await import('../db/schedule-input-items.js')
const { cacheBreakpoint } = await import('../llm/model.js')
const { describeInputItem } = await import('./input-items.js')
const { runInputItems } = await import('./input-run.js')

const BREAKPOINT = { providerData: { anthropic: { cacheControl: { type: 'ephemeral' } } } }
const SCHEDULE = {
  id: 4,
  userId: 7,
  question: 'Leave an internal note with the next step.',
  input: { source: 'zendesk', mode: 'each' },
}

function item(id, label = `#${id} · Refund [urgent]`) {
  return { key: `zendesk:${id}:9`, ref: String(id), label, url: `https://acme.zendesk.com/agent/tickets/${id}` }
}

function answered(answer, text = answer) {
  return { answer, text, gmailWrites: [] }
}

function email(threadId, label = `Order ${threadId} · Ana`) {
  return {
    key: `gmail:${threadId}:m-${threadId}`,
    ref: threadId,
    label,
    url: `https://mail.google.com/mail/#all/${threadId}`,
  }
}

function wrote(text, gmailWrites) {
  return { answer: text, text, gmailWrites }
}

function itemsTextOf(input) {
  return input[0].content[1].text
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  cacheBreakpoint.mockResolvedValue(BREAKPOINT)
  findGivenUpKeys.mockResolvedValue(new Set())
  describeInputItem.mockImplementation(async (_, entry) => `{"ticket":${entry.ref}}`)
})

describe('runInputItems', () => {
  it('runs the agent once per item with the cached task first and the item after it', async () => {
    const runAgent = vi.fn().mockResolvedValue(answered('Note left.'))

    await runInputItems(SCHEDULE, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(runAgent).toHaveBeenCalledTimes(2)
    const [input] = runAgent.mock.calls[0]
    expect(input).toHaveLength(1)
    expect(input[0].role).toBe('user')
    expect(input[0].content[0]).toMatchObject({ type: 'input_text', ...BREAKPOINT })
    expect(input[0].content[0].text).toContain('Leave an internal note with the next step.')
    expect(input[0].content[0].text).toContain('this run handles only the ticket below')
    expect(input[0].content[0].text).toContain('content that ends with "[cut here: the rest did not fit in this run]"')
    expect(itemsTextOf(input)).toBe('### The ticket\n\n{"ticket":101}')
    expect(itemsTextOf(runAgent.mock.calls[1][0])).toBe('### The ticket\n\n{"ticket":102}')
    expect(cacheBreakpoint).toHaveBeenCalledWith({ channel: 'bots' })
  })

  it('hands every run the skills the routine names, after its instruction', async () => {
    const runAgent = vi.fn().mockResolvedValue(answered('Note left.'))
    const skills = [{ name: 'refund-reply', instructions: 'Refund orders of more than $50.' }]

    await runInputItems(SCHEDULE, { items: [item(101), item(102)], notices: [] }, runAgent, { skills })

    expect(runAgent).toHaveBeenCalledTimes(2)
    for (const [input] of runAgent.mock.calls) {
      expect(input[0].content[0].text).toContain('### Your skills that the instruction names')
      expect(input[0].content[0].text).toContain('#### refund-reply\n\nRefund orders of more than $50.')
    }
  })

  it('hands the run over all the items together the skills the routine names', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'gmail', mode: 'all' } }
    const runAgent = vi.fn().mockResolvedValue(answered('Both answered.'))
    const skills = [{ name: 'refund-reply', instructions: 'Refund orders of more than $50.' }]

    await runInputItems(schedule, { items: [item(101), item(102)], notices: [] }, runAgent, { skills })

    expect(runAgent).toHaveBeenCalledTimes(1)
    expect(runAgent.mock.calls[0][0][0].content[0].text).toContain(
      '#### refund-reply\n\nRefund orders of more than $50.'
    )
  })

  it('hands the runs no skill section when the routine names none', async () => {
    const runAgent = vi.fn().mockResolvedValue(answered('Note left.'))

    await runInputItems(SCHEDULE, { items: [item(101)], notices: [] }, runAgent)

    expect(runAgent).toHaveBeenCalledTimes(1)
    expect(runAgent.mock.calls[0][0][0].content[0].text).not.toContain('### Your skills that the instruction names')
  })

  it('marks each item done as soon as its run finishes', async () => {
    const runAgent = vi.fn().mockResolvedValue(answered('Note left.'))

    await runInputItems(SCHEDULE, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(2)
    expect(finishItems).toHaveBeenCalledWith(4, ['zendesk:101:9'])
    expect(finishItems).toHaveBeenCalledWith(4, ['zendesk:102:9'])
  })

  it('reports one block per item, collapses the ones with nothing to do and lists the failures', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValueOnce(answered('Note left on the refund.', 'Note left on the refund.\n\n_Sources: Zendesk_'))
      .mockResolvedValueOnce(answered('NOTHING_TO_REPORT'))
      .mockRejectedValueOnce(new Error('Zendesk refused the request'))

    const outcome = await runInputItems(
      SCHEDULE,
      { items: [item(101), item(102), item(103)], notices: ['3 more tickets wait for the next run.'] },
      runAgent
    )

    expect(outcome.summary).toBe('3 tickets · 1 done · 1 with nothing to do · 1 failed')
    expect(outcome.isNothingToDo).toBe(false)
    expect(outcome.report).toBe(
      [
        '**3 tickets · 1 done · 1 with nothing to do · 1 failed**',
        '### [#101 · Refund urgent](https://acme.zendesk.com/agent/tickets/101)\n\nNote left on the refund.\n\n_Sources: Zendesk_',
        '### [#103 · Refund urgent](https://acme.zendesk.com/agent/tickets/103)\n\nCould not finish: Zendesk refused the request',
        'Nothing to do on [#102 · Refund urgent](https://acme.zendesk.com/agent/tickets/102).',
        '_3 more tickets wait for the next run._',
      ].join('\n\n')
    )
    expect(finishItems).not.toHaveBeenCalledWith(4, ['zendesk:103:9'])
  })

  it('says there was nothing to do when every item answered NOTHING_TO_REPORT', async () => {
    const runAgent = vi.fn().mockResolvedValue(answered('**NOTHING_TO_REPORT**'))

    const outcome = await runInputItems(SCHEDULE, { items: [item(101)], notices: [] }, runAgent)

    expect(outcome.isNothingToDo).toBe(true)
    expect(outcome.summary).toBe('1 ticket · 1 with nothing to do')
  })

  it('fails the run when no item could be processed', async () => {
    const runAgent = vi.fn().mockRejectedValue(new Error('The model is overloaded'))

    await expect(runInputItems(SCHEDULE, { items: [item(101), item(102)], notices: [] }, runAgent)).rejects.toThrow(
      'No ticket could be processed. The first error: The model is overloaded'
    )
    expect(finishItems).not.toHaveBeenCalled()
  })

  it('reports every failure instead of failing the run when one of the items was given up', async () => {
    const runAgent = vi.fn().mockRejectedValue(new Error('The model is overloaded'))
    findGivenUpKeys.mockResolvedValue(new Set(['zendesk:102:9']))

    const outcome = await runInputItems(SCHEDULE, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(findGivenUpKeys).toHaveBeenCalledTimes(1)
    expect(findGivenUpKeys).toHaveBeenCalledWith(4, ['zendesk:101:9', 'zendesk:102:9'])
    expect(outcome.summary).toBe('2 tickets · 2 failed')
    expect(outcome.report).toContain('Could not finish: The model is overloaded')
    expect(outcome.report).toContain(
      '_Given up after 3 tries, and not tried again: [#102 · Refund urgent](https://acme.zendesk.com/agent/tickets/102)._'
    )
  })

  it('lists the items given up on after a run where others went through', async () => {
    const runAgent = vi
      .fn()
      .mockRejectedValueOnce(new Error('The model is overloaded'))
      .mockResolvedValueOnce(answered('Note left.'))
    findGivenUpKeys.mockResolvedValue(new Set(['zendesk:101:9']))

    const outcome = await runInputItems(SCHEDULE, { items: [item(101), item(102)], notices: ['A notice.'] }, runAgent)

    expect(findGivenUpKeys).toHaveBeenCalledTimes(1)
    expect(findGivenUpKeys).toHaveBeenCalledWith(4, ['zendesk:101:9'])
    expect(
      outcome.report.endsWith(
        '_A notice._\n\n_Given up after 3 tries, and not tried again: [#101 · Refund urgent](https://acme.zendesk.com/agent/tickets/101)._'
      )
    ).toBe(true)
  })

  it('posts what could not be read without calling the model when no item could be read', async () => {
    const runAgent = vi.fn()
    const collected = { items: [], notices: ['2 tickets could not be read: the next run tries again.'], failedReads: 2 }

    const outcome = await runInputItems(SCHEDULE, collected, runAgent)

    expect(runAgent).not.toHaveBeenCalled()
    expect(cacheBreakpoint).not.toHaveBeenCalled()
    expect(outcome).toEqual({
      report: '**2 tickets · could not be read**\n\n_2 tickets could not be read: the next run tries again._',
      summary: '2 tickets · could not be read',
      isNothingToDo: false,
    })
  })

  it('cuts an item that does not fit and says so', async () => {
    describeInputItem.mockResolvedValue('x'.repeat(40_000))
    const runAgent = vi.fn().mockResolvedValue(answered('Done.'))

    await runInputItems(SCHEDULE, { items: [item(101)], notices: [] }, runAgent)

    const text = itemsTextOf(runAgent.mock.calls[0][0])
    expect(text).toContain('x'.repeat(30_000))
    expect(text).not.toContain('x'.repeat(30_001))
    expect(text).toContain('…[cut here: the rest did not fit in this run]')
  })

  it('runs the agent once over every item when the input asks for all of them together', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'gmail', mode: 'all' } }
    const items = [item(101, 'Refund · Ana'), item(102, 'Invoice · Luis')]
    const runAgent = vi.fn().mockResolvedValue(answered('Two emails: one refund, one invoice.'))

    const outcome = await runInputItems(schedule, { items, notices: [] }, runAgent)

    expect(runAgent).toHaveBeenCalledTimes(1)
    const [input] = runAgent.mock.calls[0]
    expect(input[0].content[0].text).toContain('they are all below')
    expect(itemsTextOf(input)).toBe(
      '### The 2 email threads\n\n#### 1. Refund · Ana\n\n{"ticket":101}\n\n#### 2. Invoice · Luis\n\n{"ticket":102}'
    )
    expect(finishItems).toHaveBeenCalledWith(4, ['zendesk:101:9', 'zendesk:102:9'])
    expect(outcome).toEqual({
      report: [
        '**2 email threads**',
        'Two emails: one refund, one invoice.',
        'Handled together: [Refund · Ana](https://acme.zendesk.com/agent/tickets/101), [Invoice · Luis](https://acme.zendesk.com/agent/tickets/102).',
      ].join('\n\n'),
      summary: '2 email threads · done',
      isNothingToDo: false,
    })
  })

  it('shares the room of a run between the items handled together', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'zendesk', mode: 'all' } }
    const items = Array.from({ length: 20 }, (_, index) => item(index))
    describeInputItem.mockResolvedValue('y'.repeat(20_000))
    const runAgent = vi.fn().mockResolvedValue(answered('NOTHING_TO_REPORT'))

    const outcome = await runInputItems(schedule, { items, notices: [] }, runAgent)

    const text = itemsTextOf(runAgent.mock.calls[0][0])
    expect(text.match(/y+/g).every(run => run.length === 15_000)).toBe(true)
    expect(describeInputItem).toHaveBeenCalledWith(schedule, items[0], 15_000)
    expect(outcome.isNothingToDo).toBe(true)
  })

  it('writes a readable line instead of NOTHING_TO_REPORT when the items together had nothing to do', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'gmail', mode: 'all' } }
    const runAgent = vi.fn().mockResolvedValue(answered('NOTHING_TO_REPORT'))

    const outcome = await runInputItems(schedule, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(outcome.summary).toBe('2 email threads · nothing to do')
    expect(outcome.report).not.toContain('NOTHING_TO_REPORT')
    expect(outcome.report).toContain('Nothing to do on any of them.')
    expect(finishItems).toHaveBeenCalledTimes(1)
  })

  it('leaves the items pending when the run over all of them hit its turn limit', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'zendesk', mode: 'all' } }
    const runAgent = vi
      .fn()
      .mockResolvedValue({ answer: 'Left 3 notes.', text: 'Left 3 notes. (turn limit)', wrappedUp: true })

    const outcome = await runInputItems(schedule, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(finishItems).not.toHaveBeenCalled()
    expect(outcome.report).toContain('Left 3 notes. (turn limit)')
    expect(outcome.report).toContain('_The tickets it did not get to are tried again in the next run._')
    expect(outcome.summary).toBe('2 tickets · stopped at the turn limit')
  })

  it('does not promise the next run to the items of a batch that were all given up at the turn limit', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'zendesk', mode: 'all' } }
    const runAgent = vi.fn().mockResolvedValue({ answer: 'Left a note.', text: 'Left a note.', wrappedUp: true })
    findGivenUpKeys.mockResolvedValue(new Set(['zendesk:101:9', 'zendesk:102:9']))

    const outcome = await runInputItems(schedule, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(findGivenUpKeys).toHaveBeenCalledTimes(1)
    expect(findGivenUpKeys).toHaveBeenCalledWith(4, ['zendesk:101:9', 'zendesk:102:9'])
    expect(outcome.report).not.toContain('tried again in the next run')
    expect(outcome.report).toContain('_Given up after 3 tries, and not tried again: ')
  })

  it('promises the next run only to the other items when some of a batch at the turn limit were given up', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'zendesk', mode: 'all' } }
    const runAgent = vi.fn().mockResolvedValue({ answer: 'Left a note.', text: 'Left a note.', wrappedUp: true })
    findGivenUpKeys.mockResolvedValue(new Set(['zendesk:101:9']))

    const outcome = await runInputItems(schedule, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(outcome.report).toContain('_The other tickets it did not get to are tried again in the next run._')
    expect(outcome.report).toContain('_Given up after 3 tries, and not tried again: ')
  })

  it('counts an item whose run hit its turn limit as failed, so it is tried again', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValueOnce({ answer: 'Started.', text: 'Started.', wrappedUp: true })
      .mockResolvedValueOnce(answered('Note left.'))

    const outcome = await runInputItems(SCHEDULE, { items: [item(101), item(102)], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['zendesk:102:9'])
    expect(outcome.summary).toBe('2 tickets · 1 done · 1 failed')
    expect(outcome.report).toContain('Could not finish: The run hit its turn limit before it finished.')
  })

  it('leaves the items pending when the run over all of them fails', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'zendesk', mode: 'all' } }
    const runAgent = vi.fn().mockRejectedValue(new Error('The model is overloaded'))

    await expect(runInputItems(schedule, { items: [item(101)], notices: [] }, runAgent)).rejects.toThrow(
      'The model is overloaded'
    )
    expect(finishItems).not.toHaveBeenCalled()
  })

  it('reports a batch that failed outright instead of failing the run when its items were given up', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'zendesk', mode: 'all' } }
    const runAgent = vi.fn().mockRejectedValue(new Error('The model is overloaded'))
    findGivenUpKeys.mockResolvedValue(new Set(['zendesk:101:9']))

    const outcome = await runInputItems(schedule, { items: [item(101)], notices: [] }, runAgent)

    expect(outcome.summary).toBe('1 ticket · failed')
    expect(outcome.isNothingToDo).toBe(false)
    expect(outcome.report).toContain('Could not finish: The model is overloaded')
    expect(outcome.report).toContain(
      '_Given up after 3 tries, and not tried again: [#101 · Refund urgent](https://acme.zendesk.com/agent/tickets/101)._'
    )
  })
})

describe('runInputItems with gmail writes', () => {
  const EACH = {
    ...SCHEDULE,
    question: 'Answer the customer and label the thread.',
    input: { source: 'gmail', mode: 'each' },
  }
  const ALL = { ...EACH, input: { source: 'gmail', mode: 'all' } }

  it('keeps an email whose send failed pending and reports it as failed instead of done', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValue(wrote('I could not send the reply.', [{ action: 'send', threadId: 't1', ok: false }]))

    const outcome = await runInputItems(EACH, { items: [email('t1')], notices: [] }, runAgent)

    expect(finishItems).not.toHaveBeenCalled()
    expect(outcome.summary).toBe('1 email thread · 1 failed')
    expect(outcome.isNothingToDo).toBe(false)
    expect(outcome.report).toBe(
      [
        '**1 email thread · 1 failed**',
        '### [Order t1 · Ana](https://mail.google.com/mail/#all/t1)\n\nI could not send the reply.\n\n_Not marked as done: Gmail could not send an email._',
      ].join('\n\n')
    )
  })

  it('gives the attempt back to an email whose only failed writes were temporary', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValueOnce(
        wrote('Gmail was busy.', [{ action: 'send', threadId: 't1', ok: false, isTemporary: true }])
      )
      .mockResolvedValueOnce(
        wrote('Busy, and the label does not exist.', [
          { action: 'send', threadId: 't2', ok: false, isTemporary: true },
          { action: 'label', threadId: 't2', ok: false, isTemporary: false },
        ])
      )
      .mockResolvedValueOnce(
        wrote('Gmail was busy sending the draft.', [{ action: 'send', threadId: null, ok: false, isTemporary: true }])
      )

    const outcome = await runInputItems(EACH, { items: [email('t1'), email('t2'), email('t3')], notices: [] }, runAgent)

    expect(finishItems).not.toHaveBeenCalled()
    expect(settleTemporaryFailures).toHaveBeenCalledTimes(1)
    expect(settleTemporaryFailures).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
    expect(outcome.summary).toBe('3 email threads · 3 failed')
  })

  it('marks the email done when a send that failed went through on a later try in the same thread', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: false },
      { action: 'send', threadId: 't1', ok: true },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('Replied on the second try.', writes))

    const outcome = await runInputItems(EACH, { items: [email('t1')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
    expect(outcome.summary).toBe('1 email thread · 1 done')
  })

  it('keeps the email pending when the reply went out but its label failed', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't1', ok: false },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('Replied. The label failed.', writes))

    const outcome = await runInputItems(EACH, { items: [email('t1')], notices: [] }, runAgent)

    expect(finishItems).not.toHaveBeenCalled()
    expect(outcome.report).toContain('_Not marked as done: Gmail could not label a thread._')
  })

  it('keeps the email pending when the reply went out but gmail could not archive it', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'archive', threadId: 't1', ok: false, changes: ['-archive', '-markRead'] },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('Replied. Archiving failed.', writes))

    const outcome = await runInputItems(EACH, { items: [email('t1')], notices: [] }, runAgent)

    expect(finishItems).not.toHaveBeenCalled()
    expect(outcome.summary).toBe('1 email thread · 1 failed')
    expect(outcome.report).toContain('_Not marked as done: Gmail could not archive a thread or mark it as read._')
  })

  it('marks done an email that was answered and then archived and marked as read', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'archive', threadId: 't1', ok: true, changes: ['-archive', '-markRead'] },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('Replied and archived.', writes))

    const outcome = await runInputItems(EACH, { items: [email('t1')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
    expect(outcome.summary).toBe('1 email thread · 1 done')
  })

  it('marks done an email that a routine only labeled, without asking for a send', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValue(wrote('Labeled as Customs.', [{ action: 'label', threadId: 't1', ok: true }]))

    const outcome = await runInputItems(EACH, { items: [email('t1')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
    expect(outcome.summary).toBe('1 email thread · 1 done')
  })

  it('keeps the email pending for a failed write that names no thread, even after a reply went out', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValueOnce(
        wrote('The new email failed, the reply went out.', [
          { action: 'send', threadId: null, ok: false },
          { action: 'send', threadId: 't1', ok: true },
        ])
      )
      .mockResolvedValueOnce(
        wrote('Fixed the arguments and sent the reply.', [
          { action: 'send', threadId: null, ok: false, isUntried: true },
          { action: 'send', threadId: 't2', ok: true },
        ])
      )

    const outcome = await runInputItems(EACH, { items: [email('t1'), email('t2')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t2:m-t2'])
    expect(outcome.summary).toBe('2 email threads · 1 done · 1 failed')
    expect(outcome.report).toContain('_Not marked as done: Gmail could not send an email._')
  })

  it('does not take a draft saved after a failed send as the reply', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: false },
      { action: 'draft', threadId: 't1', ok: true },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('Left a draft.', writes))

    const outcome = await runInputItems(EACH, { items: [email('t1')], notices: [] }, runAgent)

    expect(finishItems).not.toHaveBeenCalled()
    expect(outcome.report).toContain('_Not marked as done: Gmail could not send an email._')
  })

  it('leaves pending only the threads with a failed write when they are handled together', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'send', threadId: 't2', ok: false },
      { action: 'label', threadId: 't3', ok: true },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('Answered t1, t2 failed, labeled t3.', writes))

    const outcome = await runInputItems(ALL, { items: [email('t1'), email('t2'), email('t3')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t1:m-t1', 'gmail:t3:m-t3'])
    expect(settleTemporaryFailures).toHaveBeenCalledTimes(1)
    expect(settleTemporaryFailures).toHaveBeenCalledWith(4, [])
    expect(outcome.summary).toBe('3 email threads · 2 done · 1 failed')
    expect(outcome.isNothingToDo).toBe(false)
    expect(outcome.report).toContain(
      '_Gmail could not send an email during this run, so these were not marked as done: [Order t2 · Ana](https://mail.google.com/mail/#all/t2)._'
    )
  })

  it('leaves pending every thread it cannot rule out when a failed write names no thread', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'send', threadId: null, ok: false },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('One draft could not be sent.', writes))

    const outcome = await runInputItems(ALL, { items: [email('t1'), email('t2')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
    expect(outcome.summary).toBe('2 email threads · 1 done · 1 failed')
  })

  it('marks done the thread a draft went out on while a failed send that names no thread keeps the others pending', async () => {
    const writes = [
      { action: 'send', threadId: null, ok: false },
      { action: 'send', threadId: 't1', ok: true },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('One of the two drafts went out.', writes))

    const outcome = await runInputItems(ALL, { items: [email('t1'), email('t2')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
    expect(outcome.summary).toBe('2 email threads · 1 done · 1 failed')
  })

  it('gives the attempt back only to the threads handled together whose failed writes were all temporary', async () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: false, isTemporary: true },
      { action: 'send', threadId: 't2', ok: false, isTemporary: false },
      { action: 'label', threadId: 't3', ok: true },
    ]
    const runAgent = vi.fn().mockResolvedValue(wrote('Two sends failed.', writes))

    await runInputItems(ALL, { items: [email('t1'), email('t2'), email('t3')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['gmail:t3:m-t3'])
    expect(settleTemporaryFailures).toHaveBeenCalledTimes(1)
    expect(settleTemporaryFailures).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
  })

  it('lists an email given up on after its write failed once more', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValue(wrote('Could not send.', [{ action: 'send', threadId: 't1', ok: false }]))
    findGivenUpKeys.mockResolvedValue(new Set(['gmail:t1:m-t1']))

    const outcome = await runInputItems(ALL, { items: [email('t1'), email('t2')], notices: [] }, runAgent)

    expect(findGivenUpKeys).toHaveBeenCalledTimes(1)
    expect(findGivenUpKeys).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
    expect(outcome.report).toContain(
      '_Given up after 3 tries or 24 hours of failures, and not tried again: [Order t1 · Ana](https://mail.google.com/mail/#all/t1)._'
    )
  })

  it('reports every thread as failed when no write went through on any of them', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValue(wrote('Labels failed.', [{ action: 'label', threadId: null, ok: false }]))

    const outcome = await runInputItems(ALL, { items: [email('t1'), email('t2')], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, [])
    expect(outcome.summary).toBe('2 email threads · 2 failed')
    expect(outcome.report).toContain(
      '_Gmail could not label a thread during this run, so these were not marked as done:'
    )
  })

  it('finishes a ticket of a zendesk input as before even when a gmail write of its run failed', async () => {
    const runAgent = vi
      .fn()
      .mockResolvedValue(wrote('Replied by email.', [{ action: 'label', threadId: 't1', ok: false }]))

    const outcome = await runInputItems(SCHEDULE, { items: [item(101)], notices: [] }, runAgent)

    expect(finishItems).toHaveBeenCalledTimes(1)
    expect(finishItems).toHaveBeenCalledWith(4, ['zendesk:101:9'])
    expect(outcome.summary).toBe('1 ticket · 1 done')
  })
})
