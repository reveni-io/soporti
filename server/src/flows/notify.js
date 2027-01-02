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
const RUN_PARAM = 'run'

const TURNED_OFF = 'is off'
const MAY_HAVE_MISSED = 'may have missed messages'
const CANNOT_CHECK = 'cannot check what starts it'

const TURNED_OFF_TAG = 'flow-off'
const MAY_HAVE_MISSED_TAG = 'flow-missed'
const CANNOT_CHECK_TAG = 'flow-check'
const ASK_TAG_PREFIX = 'flow-ask-'
const RUN_TAG_PREFIX = 'flow-run-'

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
    notifyUser(ask.userId, {
      title: redactSecrets(flow.name),
      body: redactSecrets(ask.text),
      url: path,
      tag: `${ASK_TAG_PREFIX}${ask.id}`,
    }),
  ])
}

async function tellOwner(flow, { path, status, reason, about, tag }) {
  const shown = redactSecrets(reason)
  const message = `*${plainSlackText(redactSecrets(flow.name))}* ${status}. ${plainSlackText(shown)}\n${config.publicUrl}${path}`

  await Promise.all([
    messageOnSlack(flow.userId, { send: recipient => postDirectMessage(recipient, message), about }),
    notifyUser(flow.userId, { title: redactSecrets(`${flow.name} ${status}`), body: shown, url: path, tag }),
  ])
}

export async function notifyFlowEnded(flow, { runId, status, reason }) {
  const path = `${FLOWS_PATH}/${flow.id}/${RUNS_VIEW}?${RUN_PARAM}=${runId}`

  await tellOwner(flow, { path, status, reason, about: `run ${runId}`, tag: `${RUN_TAG_PREFIX}${runId}` })
}

function tellAboutFlow(flow, { status, reason, tag }) {
  const path = `${FLOWS_PATH}/${flow.id}`

  return tellOwner(flow, { path, status, reason, about: `flow ${flow.id}`, tag: `${tag}-${flow.id}` })
}

export async function notifyFlowTurnedOff(flow, reason) {
  await tellAboutFlow(flow, { status: TURNED_OFF, reason, tag: TURNED_OFF_TAG })
}

export async function notifyFlowCannotCheck(flow, reason) {
  await tellAboutFlow(flow, { status: CANNOT_CHECK, reason, tag: CANNOT_CHECK_TAG })
}

export async function notifyFlowMissed(flow, reason) {
  await tellAboutFlow(flow, { status: MAY_HAVE_MISSED, reason, tag: MAY_HAVE_MISSED_TAG })
}
