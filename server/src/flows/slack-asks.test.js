import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../config.js', () => ({ default: { publicUrl: 'https://soporti.example.com' } }))
vi.mock('../db/flow-asks.js', async importOriginal => ({
  ...(await importOriginal()),
  answerFlowAsk: vi.fn(),
  getFlowAsk: vi.fn(),
}))
vi.mock('../db/users.js', () => ({ findUserByEmail: vi.fn() }))
vi.mock('./run.js', () => ({ continueFlowRun: vi.fn() }))

const { answerFlowAsk, getFlowAsk } = await import('../db/flow-asks.js')
const { findUserByEmail } = await import('../db/users.js')
const { continueFlowRun } = await import('./run.js')
const { buildAskMessage, registerFlowAskActions } = await import('./slack-asks.js')

const FLOW = { id: 3, name: 'Legal reply' }
const APPROVAL = {
  id: 21,
  runId: 11,
  userId: 9,
  kind: 'approval',
  title: 'You say yes',
  text: 'We will delete it.\nWithin 30 days.',
  isEditable: true,
  flowName: 'Legal reply',
}

function captureHandler() {
  const app = { action: vi.fn() }

  registerFlowAskActions(app)

  return app.action.mock.calls[0]
}

function click(handler, { port = 'yes', askId = '21' } = {}) {
  const tools = {
    ack: vi.fn(),
    respond: vi.fn(),
    client: { users: { info: vi.fn().mockResolvedValue({ user: { profile: { email: 'lead@example.com' } } }) } },
  }

  return handler({
    ...tools,
    action: { action_id: `flow_ask_${port}`, value: askId },
    body: { user: { id: 'U9' } },
  }).then(() => tools)
}

describe('buildAskMessage', () => {
  it('quotes what the approval shows and adds Yes and No buttons', () => {
    const { text, blocks } = buildAskMessage(FLOW, APPROVAL)

    expect(text).toBe(
      '*Legal reply* needs a yes or a no from you at "You say yes".\nhttps://soporti.example.com/flows/asks/21'
    )
    expect(blocks[0].text.text).toBe(
      '*Legal reply* needs a yes or a no from you at "You say yes".\n> We will delete it.\n> Within 30 days.\n<https://soporti.example.com/flows/asks/21|Read it or change it in Soporti>'
    )
    expect(blocks[1].elements.map(element => [element.action_id, element.value, element.style])).toEqual([
      ['flow_ask_yes', '21', 'primary'],
      ['flow_ask_no', '21', undefined],
    ])
  })

  it('sends a question to Soporti to be answered, and cuts what is too long for Slack', () => {
    const { blocks } = buildAskMessage(FLOW, { ...APPROVAL, kind: 'question', text: 'x'.repeat(3000) })

    expect(blocks).toHaveLength(1)
    expect(blocks[0].text.text.length).toBeLessThanOrEqual(3000)
    expect(blocks[0].text.text).toContain('x…\n<')
    expect(blocks[0].text.text).toMatch(/\|Answer in Soporti>$/)
  })

  it('keeps a long text of many short lines within what Slack takes, quote marks included', () => {
    const { blocks } = buildAskMessage(FLOW, { ...APPROVAL, kind: 'question', text: 'ok\n'.repeat(1333) })

    expect(blocks[0].text.text.length).toBeLessThanOrEqual(3000)
    expect(blocks[0].text.text).toMatch(/\|Answer in Soporti>$/)
  })

  it('offers no buttons for an approval too long to show whole, only the link to read it in Soporti', () => {
    const { blocks } = buildAskMessage(FLOW, { ...APPROVAL, text: 'x'.repeat(2900) })

    expect(blocks).toHaveLength(1)
    expect(blocks[0].text.text).toContain('x…\n<')
    expect(blocks[0].text.text).toMatch(/\|Not all of it shows in Slack: read it whole and answer in Soporti>$/)
  })

  it('offers no buttons when Slack hides a secret in the text, so nobody says yes to what they did not see', async () => {
    const text = `Send the key sk-${'a'.repeat(24)} to the customer?`
    const [, handler] = captureHandler()
    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({ ...APPROVAL, text })

    const { blocks } = buildAskMessage(FLOW, { ...APPROVAL, text })
    const { respond } = await click(handler)

    expect(blocks).toHaveLength(1)
    expect(blocks[0].text.text).not.toContain('sk-aaaa')
    expect(blocks[0].text.text).toMatch(/\|Not all of it shows in Slack: read it whole and answer in Soporti>$/)
    expect(answerFlowAsk).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      response_type: 'ephemeral',
      replace_original: false,
      text: 'Slack cannot show all of this. Read it whole and answer it in Soporti.',
    })
  })

  it('hides a secret written in the name of the flow or the block', () => {
    const secret = `sk-${'a'.repeat(24)}`

    const { text, blocks } = buildAskMessage({ ...FLOW, name: `Legal ${secret}` }, { ...APPROVAL, title: secret })

    expect(text).toBe(
      '*Legal [redacted]* needs a yes or a no from you at "[redacted]".\nhttps://soporti.example.com/flows/asks/21'
    )
    expect(blocks[0].text.text).not.toContain(secret)
    expect(blocks[0].text.text).toContain('*Legal [redacted]* needs a yes or a no from you at "[redacted]".')
  })

  it('shows a mention in the name of the flow or the block as plain text, and never cuts what stands for a sign', () => {
    const { blocks } = buildAskMessage(
      { ...FLOW, name: '<!here> Legal' },
      { ...APPROVAL, title: '<!channel>', text: `${'x'.repeat(2440)}${'&'.repeat(20)}` }
    )

    expect(blocks[0].text.text).toContain('*&lt;!here&gt; Legal* needs a yes or a no from you at "&lt;!channel&gt;".')
    expect(blocks[0].text.text).toContain('x…\n<')
    expect(blocks[0].text.text.length).toBeLessThanOrEqual(3000)
  })

  it('shows links and mentions written in the approval as plain text', () => {
    const { blocks } = buildAskMessage(FLOW, { ...APPROVAL, text: '<https://phish.example|Confirm here> & <!channel>' })

    expect(blocks[0].text.text).toContain('\n> &lt;https://phish.example|Confirm here&gt; &amp; &lt;!channel&gt;\n')
  })
})

describe('registerFlowAskActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue(APPROVAL)
    continueFlowRun.mockResolvedValue()
  })

  it('takes a yes from whoever was asked, with the text as shown, and goes on with the run', async () => {
    const [actionId, handler] = captureHandler()
    answerFlowAsk.mockResolvedValue({ answer: { port: 'yes' } })

    const { ack, respond, client } = await click(handler)

    expect(actionId.test('flow_ask_no')).toBe(true)
    expect(ack).toHaveBeenCalledTimes(1)
    expect(client.users.info).toHaveBeenCalledTimes(1)
    expect(client.users.info).toHaveBeenCalledWith({ user: 'U9' })
    expect(getFlowAsk).toHaveBeenCalledTimes(1)
    expect(getFlowAsk).toHaveBeenCalledWith(21, 9)
    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'yes', text: 'We will delete it.\nWithin 30 days.' })
    expect(continueFlowRun).toHaveBeenCalledTimes(1)
    expect(continueFlowRun).toHaveBeenCalledWith(11)
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: '*Legal reply*: You said yes. The flow goes on through Yes.',
    })
  })

  it('offers buttons only for a text that fits whole whatever the flow is renamed to, and takes their answer after a rename', async () => {
    const [, handler] = captureHandler()
    const text = 'x'.repeat(2400)
    const widest = '&'.repeat(80)
    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({ ...APPROVAL, text, flowName: widest })
    answerFlowAsk.mockResolvedValue({ answer: { port: 'yes' } })

    expect(buildAskMessage(FLOW, { ...APPROVAL, text }).blocks).toHaveLength(2)
    expect(buildAskMessage(FLOW, { ...APPROVAL, text: 'x'.repeat(2600) }).blocks).toHaveLength(1)

    const { respond } = await click(handler)

    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'yes', text })
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: `*${'&amp;'.repeat(80)}*: You said yes. The flow goes on through Yes.`,
    })
  })

  it('takes no answer from a button on an approval too long to show whole, and keeps the message with its link', async () => {
    const [, handler] = captureHandler()
    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({ ...APPROVAL, text: 'x'.repeat(2900) })

    const { respond } = await click(handler)

    expect(answerFlowAsk).not.toHaveBeenCalled()
    expect(continueFlowRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      response_type: 'ephemeral',
      replace_original: false,
      text: 'Slack cannot show all of this. Read it whole and answer it in Soporti.',
    })
  })

  it('says a too long approval already has an answer when it has one', async () => {
    const [, handler] = captureHandler()
    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({ ...APPROVAL, text: 'x'.repeat(2900), answeredAt: new Date('2026-12-21T09:00:00Z') })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler)

    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({ replace_original: true, text: 'This already has an answer.' })
  })

  it('hides a secret written in the name of the flow when it says what was answered', async () => {
    const [, handler] = captureHandler()
    const secret = `sk-${'a'.repeat(24)}`
    getFlowAsk.mockResolvedValue({ ...APPROVAL, flowName: `Legal ${secret}` })
    answerFlowAsk.mockResolvedValue({ answer: { port: 'yes' } })

    const { respond } = await click(handler)

    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: '*Legal [redacted]*: You said yes. The flow goes on through Yes.',
    })
  })

  it('says when the question was already answered', async () => {
    const [, handler] = captureHandler()
    getFlowAsk.mockResolvedValue({ ...APPROVAL, isEditable: false })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: 'no' })

    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'no' })
    expect(continueFlowRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({ replace_original: true, text: 'This already has an answer.' })
  })

  it('says the run ended when the button is pressed after it ended without an answer', async () => {
    const [, handler] = captureHandler()
    const answeredAt = new Date(Date.now() - 1000)
    getFlowAsk.mockResolvedValue({ ...APPROVAL, isEditable: false, answeredAt, answer: { closed: true } })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: 'yes' })

    expect(continueFlowRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: 'The run ended before anyone answered, so your answer no longer counts.',
    })
  })

  it('says the question already has an answer when it is pressed again after the deadline', async () => {
    const [, handler] = captureHandler()
    const expiresAt = new Date(Date.now() - 1000)
    const answeredAt = new Date(expiresAt.getTime() - 60_000)
    getFlowAsk.mockResolvedValue({ ...APPROVAL, isEditable: false, expiresAt, answeredAt })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: 'yes' })

    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({ replace_original: true, text: 'This already has an answer.' })
  })

  it('says the time ran out when the button is pressed after the deadline', async () => {
    const [, handler] = captureHandler()
    getFlowAsk.mockResolvedValue({ ...APPROVAL, isEditable: false, expiresAt: new Date(Date.now() - 1000) })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: 'yes' })

    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'yes' })
    expect(continueFlowRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: 'Its time ran out, so your answer no longer counts.',
    })
  })

  it('refuses someone who was not asked, and says so when the answer cannot be saved', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const [, handler] = captureHandler()
    findUserByEmail.mockResolvedValueOnce(null)

    const refused = await click(handler)
    getFlowAsk.mockRejectedValueOnce(new Error('DB down'))
    const failed = await click(handler)

    expect(refused.respond).toHaveBeenCalledTimes(1)
    expect(refused.respond).toHaveBeenCalledWith({
      response_type: 'ephemeral',
      replace_original: false,
      text: 'This is not yours to answer, or it is gone. Open it in Soporti.',
    })
    expect(failed.respond).toHaveBeenCalledTimes(1)
    expect(failed.respond).toHaveBeenCalledWith({
      response_type: 'ephemeral',
      replace_original: false,
      text: 'Could not save your answer. Answer it in Soporti.',
    })
    expect(answerFlowAsk).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('logs when the run cannot go on after the answer', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const [, handler] = captureHandler()
    answerFlowAsk.mockResolvedValue({ answer: { port: 'yes' } })
    continueFlowRun.mockRejectedValue(new Error('DB down'))

    await click(handler)
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to go on with run 11:', expect.any(Error))
    consoleError.mockRestore()
  })
})
