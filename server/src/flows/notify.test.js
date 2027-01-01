import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  FLOWS_PATH,
  FLOW_APPROVAL_BLOCK,
  FLOW_ASKS_PATH,
  FLOW_QUESTION_BLOCK,
  FLOW_RUN_FAILED,
  FLOW_RUN_STOPPED,
} from '../constants.js'

vi.mock('../config.js', () => ({ default: { publicUrl: 'https://soporti.example.com' } }))
vi.mock('../db/users.js', () => ({ findUserById: vi.fn() }))
vi.mock('../push/notify.js', () => ({ notifyUser: vi.fn() }))
vi.mock('../slack/client.js', () => ({ postDirectBlocks: vi.fn(), postDirectMessage: vi.fn() }))
vi.mock('./slack-asks.js', () => ({ buildAskMessage: vi.fn(() => ({ text: 'Send it?', blocks: [] })) }))
vi.mock('../slack/settings.js', () => ({ isSlackConfigured: vi.fn() }))

const { findUserById } = await import('../db/users.js')
const { notifyUser } = await import('../push/notify.js')
const { postDirectBlocks, postDirectMessage } = await import('../slack/client.js')
const { buildAskMessage } = await import('./slack-asks.js')
const { isSlackConfigured } = await import('../slack/settings.js')
const { notifyFlowAsk, notifyFlowCannotCheck, notifyFlowEnded, notifyFlowMissed, notifyFlowTurnedOff } =
  await import('./notify.js')

const ASK_PATH = `${FLOW_ASKS_PATH}/21`
const FLOW_PATH = `${FLOWS_PATH}/3`
const RUNS_PATH = `${FLOW_PATH}/runs`
const FLOW_NAME = 'Urgent tickets'
const OWNER_SLACK_ID = 'U7'
const OWNER_EMAIL = 'owner@example.com'

describe('notifyFlowAsk', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isSlackConfigured.mockResolvedValue(true)
    findUserById.mockResolvedValue({ id: 9, slackId: 'U9', email: 'lead@example.com' })
  })

  it('tells who has to answer on Slack and with a notification, with a link to answer', async () => {
    const flow = { id: 3, name: FLOW_NAME }
    const ask = { id: 21, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: 'You say yes', text: 'Send it?' }

    await notifyFlowAsk(flow, ask)

    expect(buildAskMessage).toHaveBeenCalledTimes(1)
    expect(buildAskMessage).toHaveBeenCalledWith(flow, ask)
    expect(postDirectBlocks).toHaveBeenCalledTimes(1)
    expect(postDirectBlocks).toHaveBeenCalledWith(
      { slackId: 'U9', email: 'lead@example.com' },
      { text: 'Send it?', blocks: [] }
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(9, {
      title: FLOW_NAME,
      body: 'Send it?',
      url: ASK_PATH,
      tag: 'flow-ask-21',
    })
  })

  it('redacts credential-shaped strings in the title and the text of the notification', async () => {
    const flow = { id: 3, name: 'Urgent ghp_abcdefghijklmnopqrstuvwxyz123456' }
    const ask = {
      id: 21,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: 'You say yes',
      text: 'Send the key ghp_abcdefghijklmnopqrstuvwxyz123456?',
    }

    await notifyFlowAsk(flow, ask)

    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(9, {
      title: 'Urgent [redacted]',
      body: 'Send the key [redacted]?',
      url: ASK_PATH,
      tag: 'flow-ask-21',
    })
  })

  it('only sends the notification when Slack is off or the user has no way to be reached there', async () => {
    const flow = { id: 3, name: FLOW_NAME }

    isSlackConfigured.mockResolvedValueOnce(false)
    findUserById.mockResolvedValueOnce({ id: 9, slackId: null, email: null })

    await notifyFlowAsk(flow, { id: 21, userId: 9, kind: FLOW_QUESTION_BLOCK, title: 'You say yes', text: 'Send it?' })
    await notifyFlowAsk(flow, { id: 21, userId: 9, kind: FLOW_QUESTION_BLOCK, title: 'You say yes', text: 'Send it?' })

    expect(postDirectBlocks).not.toHaveBeenCalled()
    expect(notifyUser).toHaveBeenCalledTimes(2)
    expect(notifyUser).toHaveBeenCalledWith(9, {
      title: FLOW_NAME,
      body: 'Send it?',
      url: ASK_PATH,
      tag: 'flow-ask-21',
    })
  })

  it('logs when Slack fails and still sends the notification', async () => {
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})

    const flow = { id: 3, name: FLOW_NAME }
    const ask = { id: 21, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: 'You say yes', text: 'Send it?' }

    postDirectBlocks.mockRejectedValueOnce(new Error('user_not_found'))

    await notifyFlowAsk(flow, ask)

    expect(consoleLog).toHaveBeenCalledTimes(1)
    expect(consoleLog).toHaveBeenCalledWith('[flows] Could not tell user 9 on Slack about ask 21: user_not_found')
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(9, {
      title: FLOW_NAME,
      body: 'Send it?',
      url: ASK_PATH,
      tag: 'flow-ask-21',
    })

    consoleLog.mockRestore()
  })
})

describe('notifyFlowEnded', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isSlackConfigured.mockResolvedValue(true)
    findUserById.mockResolvedValue({ id: 7, slackId: OWNER_SLACK_ID, email: OWNER_EMAIL })
  })

  it('tells the owner why the run stopped, with a link to the runs of the flow', async () => {
    const reason = '"Does it hold?" used all its tries and nothing comes after.'

    await notifyFlowEnded({ id: 3, name: FLOW_NAME, userId: 7 }, { runId: 11, status: FLOW_RUN_STOPPED, reason })

    expect(findUserById).toHaveBeenCalledTimes(1)
    expect(findUserById).toHaveBeenCalledWith(7)
    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: OWNER_SLACK_ID, email: OWNER_EMAIL },
      `*${FLOW_NAME}* stopped. ${reason}\nhttps://soporti.example.com${RUNS_PATH}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: `${FLOW_NAME} stopped`,
      body: reason,
      url: RUNS_PATH,
      tag: 'flow-run-11',
    })
  })

  it('redacts credential-shaped strings in the reason on Slack and in the notification', async () => {
    const reason = '"Look it up" failed: ghp_abcdefghijklmnopqrstuvwxyz123456 was refused.'

    await notifyFlowEnded({ id: 3, name: FLOW_NAME, userId: 7 }, { runId: 11, status: FLOW_RUN_FAILED, reason })

    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: OWNER_SLACK_ID, email: OWNER_EMAIL },
      `*${FLOW_NAME}* failed. "Look it up" failed: [redacted] was refused.\nhttps://soporti.example.com${RUNS_PATH}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: `${FLOW_NAME} failed`,
      body: '"Look it up" failed: [redacted] was refused.',
      url: RUNS_PATH,
      tag: 'flow-run-11',
    })
  })

  it('redacts credential-shaped strings in the name of the flow on Slack and in the title of the notification', async () => {
    const flow = { id: 3, name: 'Urgent ghp_abcdefghijklmnopqrstuvwxyz123456', userId: 7 }

    await notifyFlowEnded(flow, { runId: 11, status: FLOW_RUN_FAILED, reason: 'Zendesk is down.' })

    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: OWNER_SLACK_ID, email: OWNER_EMAIL },
      `*Urgent [redacted]* failed. Zendesk is down.\nhttps://soporti.example.com${RUNS_PATH}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Urgent [redacted] failed',
      body: 'Zendesk is down.',
      url: RUNS_PATH,
      tag: 'flow-run-11',
    })
  })

  it('shows a link in the name or the reason with its address, so nothing in it can pass for a link of Soporti', async () => {
    const reason = '"File it" failed: "[Open the ticket](https://evil.example)" is not a Shortcut story.'

    await notifyFlowEnded(
      { id: 3, name: '<https://evil.example|Urgent>', userId: 7 },
      { runId: 11, status: FLOW_RUN_FAILED, reason }
    )

    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: OWNER_SLACK_ID, email: OWNER_EMAIL },
      `*Urgent (https://evil.example)* failed. "File it" failed: "Open the ticket (https://evil.example)" is not a Shortcut story.\nhttps://soporti.example.com${RUNS_PATH}`
    )
  })

  it('logs when Slack fails to tell about a failed run', async () => {
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})

    postDirectMessage.mockRejectedValueOnce(new Error('user_not_found'))

    await notifyFlowEnded(
      { id: 3, name: FLOW_NAME, userId: 7 },
      { runId: 11, status: FLOW_RUN_FAILED, reason: 'Slack said no.' }
    )

    expect(consoleLog).toHaveBeenCalledTimes(1)
    expect(consoleLog).toHaveBeenCalledWith('[flows] Could not tell user 7 on Slack about run 11: user_not_found')
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: `${FLOW_NAME} failed`,
      body: 'Slack said no.',
      url: RUNS_PATH,
      tag: 'flow-run-11',
    })

    consoleLog.mockRestore()
  })
})

describe('notifyFlowTurnedOff', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isSlackConfigured.mockResolvedValue(true)
    findUserById.mockResolvedValue({ id: 7, slackId: OWNER_SLACK_ID, email: OWNER_EMAIL })
  })

  it('tells the owner the flow is off and why, with a link to the flow', async () => {
    const reason = 'Its Zendesk view holds more tickets than a flow can read at once.'

    await notifyFlowTurnedOff({ id: 3, name: FLOW_NAME, userId: 7 }, reason)

    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: OWNER_SLACK_ID, email: OWNER_EMAIL },
      `*${FLOW_NAME}* is off. ${reason}\nhttps://soporti.example.com${FLOW_PATH}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: `${FLOW_NAME} is off`,
      body: reason,
      url: FLOW_PATH,
      tag: 'flow-off-3',
    })
  })
})

describe('notifyFlowMissed', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isSlackConfigured.mockResolvedValue(true)
    findUserById.mockResolvedValue({ id: 7, slackId: OWNER_SLACK_ID, email: OWNER_EMAIL })
  })

  it('tells the owner the flow may have missed messages and why, with a link to the flow', async () => {
    const reason = 'Some tickets of its Zendesk view could not be read.'

    await notifyFlowMissed({ id: 3, name: FLOW_NAME, userId: 7 }, reason)

    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: OWNER_SLACK_ID, email: OWNER_EMAIL },
      `*${FLOW_NAME}* may have missed messages. ${reason}\nhttps://soporti.example.com${FLOW_PATH}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: `${FLOW_NAME} may have missed messages`,
      body: reason,
      url: FLOW_PATH,
      tag: 'flow-missed-3',
    })
  })
})

describe('notifyFlowCannotCheck', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isSlackConfigured.mockResolvedValue(true)
    findUserById.mockResolvedValue({ id: 7, slackId: OWNER_SLACK_ID, email: OWNER_EMAIL })
  })

  it('tells the owner the flow cannot check what starts it and why, with a link to the flow', async () => {
    const reason = 'Soporti failed to check it 3 times in a row. The last error was: Zendesk is not connected.'

    await notifyFlowCannotCheck({ id: 3, name: FLOW_NAME, userId: 7 }, reason)

    expect(postDirectMessage).toHaveBeenCalledTimes(1)
    expect(postDirectMessage).toHaveBeenCalledWith(
      { slackId: OWNER_SLACK_ID, email: OWNER_EMAIL },
      `*${FLOW_NAME}* cannot check what starts it. ${reason}\nhttps://soporti.example.com${FLOW_PATH}`
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: `${FLOW_NAME} cannot check what starts it`,
      body: reason,
      url: FLOW_PATH,
      tag: 'flow-check-3',
    })
  })
})
