import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../schedules/unattended-run.js', () => ({
  loadCustomInstructions: vi.fn(),
  runUnattended: vi.fn(),
}))
vi.mock('../slack/client.js', () => ({ postMessage: vi.fn() }))
vi.mock('../zendesk/client.js', () => ({ postInternalNote: vi.fn() }))

const { loadCustomInstructions, runUnattended } = await import('../schedules/unattended-run.js')
const { postMessage } = await import('../slack/client.js')
const { postInternalNote } = await import('../zendesk/client.js')
const { createExecutor } = await import('./executors.js')

const TRIGGER = { id: '48213', customer: 'Marta', body: 'Two items are missing.' }
const RUN = { userId: 7, trigger: TRIGGER, refs: ['ticket', 'triage'] }
const OUTPUTS = { ticket: TRIGGER, triage: { urgency: ' High ', summary: 'Two items missing.' } }

function condition(operator, value) {
  return { type: 'condition', title: 'Is it urgent?', values: { field: '@triage.urgency', operator, value } }
}

describe('createExecutor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('starts the flow with the item that triggered it', async () => {
    const execute = createExecutor(RUN)

    expect(await execute({ type: 'zendesk_tickets', values: {} }, {})).toEqual({ values: TRIGGER, port: 'out' })
  })

  it('runs a read-only agent on the filled prompt and gives back the fields it asks for', async () => {
    loadCustomInstructions.mockResolvedValue('Be brief.')
    runUnattended.mockResolvedValue({ result: { finalOutput: { urgency: 'high', summary: 'Two items missing.' } } })
    const block = {
      type: 'agent',
      values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
    }

    const result = await createExecutor(RUN)(block, OUTPUTS)

    expect(result).toEqual({ values: { urgency: 'high', summary: 'Two items missing.' }, port: 'out' })
    expect(runUnattended).toHaveBeenCalledTimes(1)
    const [task] = runUnattended.mock.calls[0]
    expect(task).toMatchObject({
      sources: ['zendesk'],
      profile: 'support',
      userId: 7,
      customInstructions: 'Be brief.',
      input: 'Read Two items are missing.',
      question: 'Read Two items are missing.',
    })
    expect(task.readOnlyOutputType.parse({ urgency: 'high', summary: 'x' })).toEqual({ urgency: 'high', summary: 'x' })
  })

  it.each([
    ['is', 'high', 'yes'],
    ['is', 'low', 'no'],
    ['is_not', 'low', 'yes'],
    ['contains', 'HIG', 'yes'],
  ])('compares the field without caring about case or spaces (%s %s)', async (operator, value, port) => {
    const result = await createExecutor(RUN)(condition(operator, value), OUTPUTS)

    expect(result).toEqual({ values: {}, port })
  })

  it('posts the filled message in the Slack channel', async () => {
    postMessage.mockResolvedValue({ channel: 'C1', ts: '1.2', permalink: 'https://slack.com/archives/C1/p12' })
    const block = { type: 'slack_message', values: { channel: '#support-urgent', text: '@triage.summary' } }

    const result = await createExecutor(RUN)(block, OUTPUTS)

    expect(result).toEqual({ values: { link: 'https://slack.com/archives/C1/p12' }, port: 'out' })
    expect(postMessage).toHaveBeenCalledTimes(1)
    expect(postMessage).toHaveBeenCalledWith('#support-urgent', 'Two items missing.')
  })

  it('leaves the filled note in the ticket that started the flow', async () => {
    postInternalNote.mockResolvedValue({ ticketId: 48213, url: 'https://x.zendesk.com/agent/tickets/48213' })
    const block = { type: 'zendesk_note', values: { text: 'Triage: @triage.summary' } }

    const result = await createExecutor(RUN)(block, OUTPUTS)

    expect(result).toEqual({ values: { link: 'https://x.zendesk.com/agent/tickets/48213' }, port: 'out' })
    expect(postInternalNote).toHaveBeenCalledTimes(1)
    expect(postInternalNote).toHaveBeenCalledWith(7, '48213', 'Triage: Two items missing.')
  })
})
