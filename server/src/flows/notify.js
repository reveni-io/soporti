import config from '../config.js'
import { FLOW_ASKS_PATH, FLOWS_PATH } from '../constants.js'
import { findUserById } from '../db/users.js'
import { notifyUser } from '../push/notify.js'
import { redactSecrets } from '../review/output-guard.js'
import { postDirectBlocks, postDirectMessage } from '../slack/client.js'
import { isSlackConfigured } from '../slack/settings.js'
import { plainSlackText } from './plain-text.js'
import { buildAskMessage } from './slack-asks.js'

const RUNS_VIEW = 'runs'
const TURNED_OFF = 'is off'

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
    notifyUser(ask.userId, { title: flow.name, body: redactSecrets(ask.text), url: path, tag: `flow-ask-${ask.id}` }),
  ])
}

async function tellOwner(flow, { path, status, reason, about, tag }) {
  const shown = redactSecrets(reason)
  const message = `*${plainSlackText(flow.name)}* ${status}. ${plainSlackText(shown)}\n${config.publicUrl}${path}`

  await Promise.all([
    messageOnSlack(flow.userId, { send: recipient => postDirectMessage(recipient, message), about }),
    notifyUser(flow.userId, { title: `${flow.name} ${status}`, body: shown, url: path, tag }),
  ])
}

export async function notifyFlowEnded(flow, { runId, status, reason }) {
  const path = `${FLOWS_PATH}/${flow.id}/${RUNS_VIEW}`

  await tellOwner(flow, { path, status, reason, about: `run ${runId}`, tag: `flow-run-${runId}` })
}

export async function notifyFlowTurnedOff(flow, reason) {
  const path = `${FLOWS_PATH}/${flow.id}`

  await tellOwner(flow, { path, status: TURNED_OFF, reason, about: `flow ${flow.id}`, tag: `flow-off-${flow.id}` })
}
