import config from '../config.js'
import { FLOW_ASKS_PATH, FLOWS_PATH } from '../constants.js'
import { findUserById } from '../db/users.js'
import { notifyUser } from '../push/notify.js'
import { postDirectBlocks, postDirectMessage } from '../slack/client.js'
import { isSlackConfigured } from '../slack/settings.js'
import { plainSlackText } from './plain-text.js'
import { buildAskMessage } from './slack-asks.js'

const RUNS_VIEW = 'runs'

async function messageOnSlack(userId, { send, about }) {
  try {
    if (!(await isSlackConfigured())) return false

    const user = await findUserById(userId)

    if (!user?.slackId && !user?.email) return false

    await send({ slackId: user.slackId, email: user.email })

    return true
  } catch (err) {
    console.log(`[flows] Could not tell user ${userId} on Slack about ${about}: ${err.message}`)
    return false
  }
}

export async function notifyFlowAsk(flow, ask) {
  const path = `${FLOW_ASKS_PATH}/${ask.id}`
  const message = buildAskMessage(flow, ask)

  await Promise.all([
    messageOnSlack(ask.userId, { send: recipient => postDirectBlocks(recipient, message), about: `ask ${ask.id}` }),
    notifyUser(ask.userId, { title: flow.name, body: ask.text, url: path, tag: `flow-ask-${ask.id}` }),
  ])
}

export async function notifyFlowEnded(flow, { runId, status, reason }) {
  const path = `${FLOWS_PATH}/${flow.id}/${RUNS_VIEW}`
  const message = `*${plainSlackText(flow.name)}* ${status}. ${plainSlackText(reason)}\n${config.publicUrl}${path}`

  await Promise.all([
    messageOnSlack(flow.userId, { send: recipient => postDirectMessage(recipient, message), about: `run ${runId}` }),
    notifyUser(flow.userId, { title: `${flow.name} ${status}`, body: reason, url: path, tag: `flow-run-${runId}` }),
  ])
}
