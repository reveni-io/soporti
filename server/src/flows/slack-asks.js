import config from '../config.js'
import { FLOW_APPROVAL_BLOCK, FLOW_ASKS_PATH, FLOW_NO_PORT, FLOW_YES_PORT } from '../constants.js'
import { answerFlowAsk, findAnswerRefusal, getFlowAsk } from '../db/flow-asks.js'
import { findUserByEmail } from '../db/users.js'
import { redactSecrets } from '../review/output-guard.js'
import { continueFlowRun } from './run.js'

const ANSWER_ACTION_RE = /^flow_ask_(yes|no)$/
const SECTION_MAX_LENGTH = 3000
const CUT_MARK = '…'
const CUT_ENTITY_RE = /&[a-z]{0,3}$/
const KIND_PROMPTS = { approval: 'needs a yes or a no from you', question: 'has a question for you' }
const ANSWERED = { yes: 'You said yes. The flow goes on through Yes.', no: 'You said no. The flow goes on through No.' }
const NOT_YOURS = 'This is not yours to answer, or it is gone. Open it in Soporti.'
const ALREADY_ANSWERED = 'This already has an answer.'
const FAILED = 'Could not save your answer. Answer it in Soporti.'
const ANSWER_BUTTONS = [
  { port: FLOW_YES_PORT, label: 'Yes, go on', style: 'primary' },
  { port: FLOW_NO_PORT, label: 'No' },
]

function escapeMrkdwn(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function shown(text) {
  return escapeMrkdwn(redactSecrets(text))
}

function quote(text) {
  return shown(text)
    .split('\n')
    .map(row => `> ${row}`)
    .join('\n')
}

function buildSectionText({ headline, text, open }) {
  const room = SECTION_MAX_LENGTH - headline.length - open.length - 2
  const quoted = quote(text)
  const body =
    quoted.length > room ? `${quoted.slice(0, room - CUT_MARK.length).replace(CUT_ENTITY_RE, '')}${CUT_MARK}` : quoted

  return `${headline}\n${body}\n${open}`
}

function toButton(askId, { port, label, style }) {
  return {
    type: 'button',
    action_id: `flow_ask_${port}`,
    text: { type: 'plain_text', text: label },
    value: String(askId),
    style,
  }
}

export function buildAskMessage(flow, ask) {
  const link = `${config.publicUrl}${FLOW_ASKS_PATH}/${ask.id}`
  const headline = `*${shown(flow.name)}* ${KIND_PROMPTS[ask.kind]} at "${shown(ask.title)}".`
  const open =
    ask.kind === FLOW_APPROVAL_BLOCK ? `<${link}|Read it or change it in Soporti>` : `<${link}|Answer in Soporti>`
  const blocks = [
    { type: 'section', text: { type: 'mrkdwn', text: buildSectionText({ headline, text: ask.text, open }) } },
  ]

  if (ask.kind === FLOW_APPROVAL_BLOCK) {
    blocks.push({ type: 'actions', elements: ANSWER_BUTTONS.map(choice => toButton(ask.id, choice)) })
  }

  return { text: `${headline}\n${link}`, blocks }
}

async function findAskOf(client, { askId, slackUserId }) {
  const { user } = await client.users.info({ user: slackUserId })
  const email = user?.profile?.email
  const person = email ? await findUserByEmail(email) : null

  return person ? getFlowAsk(askId, person.id) : null
}

async function saveAnswer(ask, port) {
  const answered = await answerFlowAsk(ask.id, ask.userId, ask.isEditable ? { port, text: ask.text } : { port })

  if (!answered) return findAnswerRefusal(ask) ?? ALREADY_ANSWERED

  continueFlowRun(ask.runId).catch(err => console.error(`[flows] Failed to go on with run ${ask.runId}:`, err))

  return `*${shown(ask.flowName)}*: ${ANSWERED[port]}`
}

async function answerFromSlack({ ack, action, body, client, respond }) {
  await ack()

  const port = ANSWER_ACTION_RE.exec(action.action_id)[1]

  try {
    const ask = await findAskOf(client, { askId: Number(action.value), slackUserId: body.user.id })

    if (!ask) return respond({ response_type: 'ephemeral', replace_original: false, text: NOT_YOURS })

    await respond({ replace_original: true, text: await saveAnswer(ask, port) })
  } catch (err) {
    console.error('[flows] Failed to answer a flow question from Slack:', err)
    await respond({ response_type: 'ephemeral', replace_original: false, text: FAILED })
  }
}

export function registerFlowAskActions(app) {
  app.action(ANSWER_ACTION_RE, answerFromSlack)
}
