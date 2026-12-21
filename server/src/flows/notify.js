import config from '../config.js'
import { findUserById } from '../db/users.js'
import { notifyUser } from '../push/notify.js'
import { postDirectMessage } from '../slack/client.js'
import { isSlackConfigured } from '../slack/settings.js'

const ASKS_PATH = '/flows/asks'
const KIND_PROMPTS = { approval: 'needs a yes or a no from you', question: 'has a question for you' }

async function messageOnSlack(userId, { message, about }) {
  try {
    if (!(await isSlackConfigured())) return false

    const user = await findUserById(userId)

    if (!user?.slackId && !user?.email) return false

    await postDirectMessage({ slackId: user.slackId, email: user.email }, message)

    return true
  } catch (err) {
    console.log(`[flows] Could not tell user ${userId} on Slack about ${about}: ${err.message}`)
    return false
  }
}

export async function notifyFlowAsk(flow, ask) {
  const path = `${ASKS_PATH}/${ask.id}`
  const headline = `*${flow.name}* ${KIND_PROMPTS[ask.kind]} at "${ask.title}".`

  await Promise.all([
    messageOnSlack(ask.userId, { message: `${headline}\n${config.publicUrl}${path}`, about: `ask ${ask.id}` }),
    notifyUser(ask.userId, { title: flow.name, body: ask.text, url: path, tag: `flow-ask-${ask.id}` }),
  ])
}

export async function notifyFlowEnded(flow, { runId, status, reason }) {
  const path = `/flows/${flow.id}/runs`
  const message = `*${flow.name}* ${status}. ${reason}\n${config.publicUrl}${path}`

  await Promise.all([
    messageOnSlack(flow.userId, { message, about: `run ${runId}` }),
    notifyUser(flow.userId, { title: `${flow.name} ${status}`, body: reason, url: path, tag: `flow-run-${runId}` }),
  ])
}
