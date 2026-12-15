import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/schedule-input-items.js', () => ({ finishItems: vi.fn() }))
vi.mock('../llm/model.js', () => ({ cacheBreakpoint: vi.fn() }))
vi.mock('./input-items.js', () => ({ describeInputItem: vi.fn() }))

const { finishItems } = await import('../db/schedule-input-items.js')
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
  return { answer, text }
}

function itemsTextOf(input) {
  return input[0].content[1].text
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  cacheBreakpoint.mockResolvedValue(BREAKPOINT)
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
})
