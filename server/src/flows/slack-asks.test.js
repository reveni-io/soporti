import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  FLOW_APPROVAL_BLOCK,
  FLOW_NAME_MAX_LENGTH,
  FLOW_NO_PORT,
  FLOW_QUESTION_BLOCK,
  FLOW_YES_PORT,
  MS_PER_SECOND,
} from '../constants.js'
import { legalReplyYesFixture } from '../__fixtures__/flow-asks.js'

vi.mock('../config.js', () => ({ default: { publicUrl: 'https://soporti.example.com' } }))
vi.mock('../db/flow-asks.js', async importOriginal => {
  return {
    ...(await importOriginal()),
    answerFlowAsk: vi.fn(),
    getFlowAsk: vi.fn(),
  }
})
vi.mock('../db/users.js', () => ({ findUserByEmail: vi.fn() }))
vi.mock('./poller.js', () => ({ continueAnsweredRun: vi.fn() }))

const { answerFlowAsk, getFlowAsk } = await import('../db/flow-asks.js')
const { findUserByEmail } = await import('../db/users.js')
const { continueAnsweredRun } = await import('./poller.js')
const { buildAskMessage, registerFlowAskActions } = await import('./slack-asks.js')

const ANSWER_LINK_END_RE = /\|Answer in Soporti>$/
const NOT_ALL_SHOWN_END_RE = /\|Not all of it shows in Slack: read it whole and answer in Soporti>$/

const ALREADY_ANSWERED_TEXT = 'This already has an answer.'
const NOT_WHOLE_TEXT = 'Slack cannot show all of this. Read it whole and answer it in Soporti.'

const SLACK_SECTION_MAX_LENGTH = 3000
const TOO_LONG_TO_SHOW_WHOLE_LENGTH = 2900
const FITS_WITH_ANY_NAME_LENGTH = 2400
const FITS_ONLY_WITH_SHORT_NAME_LENGTH = 2600
const UNDER_LIMIT_BEFORE_ESCAPING_LENGTH = 2440
const ESCAPED_SIGNS_COUNT = 20
const SHORT_LINES_PAST_LIMIT = 1333

const ANSWERED_BEFORE_DEADLINE_MS = 60_000

const KEY_PREFIX = 'sk-'
const KEY_LIKE_SECRET = `${KEY_PREFIX}${'a'.repeat(24)}`

function captureHandler() {
  const app = { action: vi.fn() }

  registerFlowAskActions(app)

  return app.action.mock.calls[0]
}

function click(handler, { port = FLOW_YES_PORT, askId = '21' } = {}) {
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
    const flow = { id: 3, name: 'Legal reply' }
    const approval = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    const { text, blocks } = buildAskMessage(flow, approval)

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

    const [listened] = captureHandler()

    expect(blocks[1].elements.filter(element => !listened.test(element.action_id))).toEqual([])
  })

  it('sends a question to Soporti to be answered, and cuts what is too long for Slack', () => {
    const flow = { id: 3, name: 'Legal reply' }
    const ask = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_QUESTION_BLOCK,
      title: 'You say yes',
      text: 'x'.repeat(SLACK_SECTION_MAX_LENGTH),
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    const { blocks } = buildAskMessage(flow, ask)

    expect(blocks).toHaveLength(1)
    expect(blocks[0].text.text.length).toBeLessThanOrEqual(SLACK_SECTION_MAX_LENGTH)
    expect(blocks[0].text.text).toContain('x…\n<')
    expect(blocks[0].text.text).toMatch(ANSWER_LINK_END_RE)
  })

  it('keeps a long text of many short lines within what Slack takes, quote marks included', () => {
    const flow = { id: 3, name: 'Legal reply' }
    const ask = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_QUESTION_BLOCK,
      title: 'You say yes',
      text: 'ok\n'.repeat(SHORT_LINES_PAST_LIMIT),
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    const { blocks } = buildAskMessage(flow, ask)

    expect(blocks[0].text.text.length).toBeLessThanOrEqual(SLACK_SECTION_MAX_LENGTH)
    expect(blocks[0].text.text).toMatch(ANSWER_LINK_END_RE)
  })

  it('offers no buttons for an approval too long to show whole, only the link to read it in Soporti', () => {
    const flow = { id: 3, name: 'Legal reply' }
    const ask = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'x'.repeat(TOO_LONG_TO_SHOW_WHOLE_LENGTH),
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    const { blocks } = buildAskMessage(flow, ask)

    expect(blocks).toHaveLength(1)
    expect(blocks[0].text.text).toContain('x…\n<')
    expect(blocks[0].text.text).toMatch(NOT_ALL_SHOWN_END_RE)
  })

  it('hides a secret written in the name of the flow or the block', () => {
    const secret = KEY_LIKE_SECRET
    const flow = { id: 3, name: `Legal ${secret}` }
    const ask = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: secret,
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    const { text, blocks } = buildAskMessage(flow, ask)

    expect(text).toBe(
      '*Legal [redacted]* needs a yes or a no from you at "[redacted]".\nhttps://soporti.example.com/flows/asks/21'
    )
    expect(blocks[0].text.text).not.toContain(secret)
    expect(blocks[0].text.text).toContain('*Legal [redacted]* needs a yes or a no from you at "[redacted]".')
  })

  it('shows a mention in the name of the flow or the block as plain text, and never cuts what stands for a sign', () => {
    const flow = { id: 3, name: '<!here> Legal' }
    const ask = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: '<!channel>',
      text: `${'x'.repeat(UNDER_LIMIT_BEFORE_ESCAPING_LENGTH)}${'&'.repeat(ESCAPED_SIGNS_COUNT)}`,
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    const { blocks } = buildAskMessage(flow, ask)

    expect(blocks[0].text.text).toContain('*&lt;!here&gt; Legal* needs a yes or a no from you at "&lt;!channel&gt;".')
    expect(blocks[0].text.text).toContain('x…\n<')
    expect(blocks[0].text.text.length).toBeLessThanOrEqual(SLACK_SECTION_MAX_LENGTH)
  })

  it('shows links and mentions written in the approval as plain text', () => {
    const flow = { id: 3, name: 'Legal reply' }
    const ask = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: '<https://phish.example|Confirm here> & <!channel>',
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    const { blocks } = buildAskMessage(flow, ask)

    expect(blocks[0].text.text).toContain('\n> &lt;https://phish.example|Confirm here&gt; &amp; &lt;!channel&gt;\n')
  })
})

describe('registerFlowAskActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findUserByEmail.mockResolvedValue({ id: 9 })
  })

  it('takes a yes from whoever was asked, with the text as shown, and goes on with the run', async () => {
    const approval = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }
    const [, handler] = captureHandler()

    getFlowAsk.mockResolvedValue(approval)
    answerFlowAsk.mockResolvedValue({ answer: { port: FLOW_YES_PORT } })

    const { ack, respond, client } = await click(handler)

    expect(ack).toHaveBeenCalledTimes(1)
    expect(ack).toHaveBeenCalledWith()
    expect(client.users.info).toHaveBeenCalledTimes(1)
    expect(client.users.info).toHaveBeenCalledWith({ user: 'U9' })
    expect(getFlowAsk).toHaveBeenCalledTimes(1)
    expect(getFlowAsk).toHaveBeenCalledWith(21, 9)
    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, {
      port: FLOW_YES_PORT,
      text: 'We will delete it.\nWithin 30 days.',
    })
    expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
    expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph: approval.graph, isTest: false })
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: legalReplyYesFixture,
    })
  })

  it('offers buttons only for a text that fits whole whatever the flow is renamed to, and takes their answer after a rename', async () => {
    const flow = { id: 3, name: 'Legal reply' }
    const approval = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }
    const [, handler] = captureHandler()
    const text = 'x'.repeat(FITS_WITH_ANY_NAME_LENGTH)
    const widest = '&'.repeat(FLOW_NAME_MAX_LENGTH)

    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({ ...approval, text, flowName: widest })
    answerFlowAsk.mockResolvedValue({ answer: { port: FLOW_YES_PORT } })

    expect(buildAskMessage(flow, { ...approval, text }).blocks).toHaveLength(2)
    expect(
      buildAskMessage(flow, { ...approval, text: 'x'.repeat(FITS_ONLY_WITH_SHORT_NAME_LENGTH) }).blocks
    ).toHaveLength(1)

    const { respond } = await click(handler)

    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: FLOW_YES_PORT, text })
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: `*${'&amp;'.repeat(FLOW_NAME_MAX_LENGTH)}*: You said yes. The flow goes on through Yes.`,
    })
  })

  it('takes no answer from a button on an approval too long to show whole, and keeps the message with its link', async () => {
    const [, handler] = captureHandler()

    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'x'.repeat(TOO_LONG_TO_SHOW_WHOLE_LENGTH),
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    })

    const { respond } = await click(handler)

    expect(answerFlowAsk).not.toHaveBeenCalled()
    expect(continueAnsweredRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      response_type: 'ephemeral',
      replace_original: false,
      text: NOT_WHOLE_TEXT,
    })
  })

  it('offers no buttons when Slack hides a secret in the text, so nobody says yes to what they did not see', async () => {
    const text = `Send the key ${KEY_LIKE_SECRET} to the customer?`
    const flow = { id: 3, name: 'Legal reply' }
    const approval = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }
    const [, handler] = captureHandler()

    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({ ...approval, text })

    const { blocks } = buildAskMessage(flow, { ...approval, text })

    const { respond } = await click(handler)

    expect(blocks).toHaveLength(1)
    expect(blocks[0].text.text).not.toContain(KEY_PREFIX)
    expect(blocks[0].text.text).toMatch(NOT_ALL_SHOWN_END_RE)
    expect(answerFlowAsk).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      response_type: 'ephemeral',
      replace_original: false,
      text: NOT_WHOLE_TEXT,
    })
  })

  it('says a too long approval already has an answer when it has one', async () => {
    const [, handler] = captureHandler()

    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk.mockResolvedValue({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'x'.repeat(TOO_LONG_TO_SHOW_WHOLE_LENGTH),
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
      answeredAt: new Date('2026-12-21T09:00:00Z'),
    })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler)

    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({ replace_original: true, text: ALREADY_ANSWERED_TEXT })
  })

  it('hides a secret written in the name of the flow when it says what was answered', async () => {
    const [, handler] = captureHandler()
    const secret = KEY_LIKE_SECRET

    getFlowAsk.mockResolvedValue({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: true,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: `Legal ${secret}`,
    })
    answerFlowAsk.mockResolvedValue({ answer: { port: FLOW_YES_PORT } })

    const { respond } = await click(handler)

    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: '*Legal [redacted]*: You said yes. The flow goes on through Yes.',
    })
  })

  it('says when the question was already answered', async () => {
    const [, handler] = captureHandler()

    getFlowAsk.mockResolvedValue({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: false,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: FLOW_NO_PORT })

    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: FLOW_NO_PORT })
    expect(continueAnsweredRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({ replace_original: true, text: ALREADY_ANSWERED_TEXT })
  })

  it('shows the answer that counted when a second press loses to the first one', async () => {
    const [, handler] = captureHandler()
    const ask = {
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: false,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
    }

    findUserByEmail.mockResolvedValue({ id: 9 })
    getFlowAsk
      .mockResolvedValueOnce(ask)
      .mockResolvedValueOnce({ ...ask, answeredAt: new Date(), answer: { port: FLOW_YES_PORT } })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: FLOW_NO_PORT })

    expect(getFlowAsk).toHaveBeenCalledTimes(2)
    expect(getFlowAsk).toHaveBeenLastCalledWith(21, 9)
    expect(continueAnsweredRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: '*Legal reply*: You said yes. The flow goes on through Yes.',
    })
  })

  it('says the run ended when the button is pressed after it ended without an answer', async () => {
    const [, handler] = captureHandler()
    const answeredAt = new Date(Date.now() - MS_PER_SECOND)

    getFlowAsk.mockResolvedValue({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: false,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
      answeredAt,
      answer: { closed: true },
    })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: FLOW_YES_PORT })

    expect(continueAnsweredRun).not.toHaveBeenCalled()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({
      replace_original: true,
      text: 'The run ended before anyone answered, so your answer no longer counts.',
    })
  })

  it('says the question already has an answer when it is pressed again after the deadline', async () => {
    const [, handler] = captureHandler()
    const expiresAt = new Date(Date.now() - MS_PER_SECOND)
    const answeredAt = new Date(expiresAt.getTime() - ANSWERED_BEFORE_DEADLINE_MS)

    getFlowAsk.mockResolvedValue({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: false,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
      expiresAt,
      answeredAt,
    })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: FLOW_YES_PORT })

    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith({ replace_original: true, text: ALREADY_ANSWERED_TEXT })
  })

  it('says the time ran out when the button is pressed after the deadline', async () => {
    const [, handler] = captureHandler()

    getFlowAsk.mockResolvedValue({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'We will delete it.\nWithin 30 days.',
      isEditable: false,
      flowId: 3,
      isTest: false,
      graph: { blocks: [], lines: [] },
      flowName: 'Legal reply',
      expiresAt: new Date(Date.now() - MS_PER_SECOND),
    })
    answerFlowAsk.mockResolvedValue(null)

    const { respond } = await click(handler, { port: FLOW_YES_PORT })

    expect(answerFlowAsk).toHaveBeenCalledTimes(1)
    expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: FLOW_YES_PORT })
    expect(continueAnsweredRun).not.toHaveBeenCalled()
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
})
