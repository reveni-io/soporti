import config from '../config.js'
import { findUserById } from '../db/users.js'
import { notifyUser } from '../push/notify.js'
import { postDirectMessage } from '../slack/client.js'
import { isSlackConfigured } from '../slack/settings.js'

const ASKS_PATH = '/flows/asks'
const KIND_PROMPTS = { approval: 'needs a yes or a no from you', question: 'has a question for you' }

async function messageOnSlack(ask, message) {
  try {
    if (!(await isSlackConfigured())) return false

    const user = await findUserById(ask.userId)

    if (!user?.slackId && !user?.email) return false

    await postDirectMessage({ slackId: user.slackId, email: user.email }, message)

    return true
  } catch (err) {
    console.log(`[flows] Could not tell user ${ask.userId} on Slack about ask ${ask.id}: ${err.message}`)
    return false
  }
}

export async function notifyFlowAsk(flow, ask) {
  const path = `${ASKS_PATH}/${ask.id}`
  const headline = `*${flow.name}* ${KIND_PROMPTS[ask.kind]} at "${ask.title}".`

  await Promise.all([
    messageOnSlack(ask, `${headline}\n${config.publicUrl}${path}`),
    notifyUser(ask.userId, { title: flow.name, body: ask.text, url: path, tag: `flow-ask-${ask.id}` }),
  ])
}
