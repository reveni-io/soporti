import config from '../config.js'
import {
  FLOW_APPROVAL_BLOCK,
  FLOW_ASKS_PATH,
  FLOW_NAME_MAX_LENGTH,
  FLOW_NO_PORT,
  FLOW_QUESTION_BLOCK,
  FLOW_YES_PORT,
} from '../constants.js'
import { answerFlowAsk, findAnswerRefusal, getFlowAsk } from '../db/flow-asks.js'
import { findUserByEmail } from '../db/users.js'
import { redactSecrets } from '../review/output-guard.js'
import { continueAnsweredRun } from './poller.js'

const ANSWER_ACTION_PREFIX = 'flow_ask_'
const ANSWER_ACTION_RE = new RegExp(`^${ANSWER_ACTION_PREFIX}(${FLOW_YES_PORT}|${FLOW_NO_PORT})$`)

const SECTION_MAX_LENGTH = 3000
const SECTION_LINE_BREAKS = 2
const CUT_MARK = '…'
const WIDEST_FLOW_NAME = '&'.repeat(FLOW_NAME_MAX_LENGTH)

const CUT_ENTITY_RE = /&[a-z]{0,3}$/
const AMPERSAND_RE = /&/g
const LESS_THAN_RE = /</g
const GREATER_THAN_RE = />/g
const MRKDWN_ESCAPES = [
  [AMPERSAND_RE, '&amp;'],
  [LESS_THAN_RE, '&lt;'],
  [GREATER_THAN_RE, '&gt;'],
]

const KIND_PROMPTS = {
  [FLOW_APPROVAL_BLOCK]: 'needs a yes or a no from you',
  [FLOW_QUESTION_BLOCK]: 'has a question for you',
}

const ANSWERED = {
  [FLOW_YES_PORT]: 'You said yes. The flow goes on through Yes.',
  [FLOW_NO_PORT]: 'You said no. The flow goes on through No.',
}

const NOT_YOURS = 'This is not yours to answer, or it is gone. Open it in Soporti.'
const ALREADY_ANSWERED = 'This already has an answer.'
const NOT_WHOLE = 'Slack cannot show all of this. Read it whole and answer it in Soporti.'

const OPEN_LABELS = {
  whole: 'Read it or change it in Soporti',
  cut: 'Not all of it shows in Slack: read it whole and answer in Soporti',
  question: 'Answer in Soporti',
}

const FAILED = 'Could not save your answer. Answer it in Soporti.'

const ANSWER_BUTTONS = [
  { port: FLOW_YES_PORT, label: 'Yes, go on', style: 'primary' },
  { port: FLOW_NO_PORT, label: 'No' },
]

function escapeMrkdwn(text) {
  return MRKDWN_ESCAPES.reduce((escaped, [pattern, entity]) => escaped.replace(pattern, entity), text)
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

function linkTo(ask, label) {
  return `<${config.publicUrl}${FLOW_ASKS_PATH}/${ask.id}|${label}>`
}

function headlineOf(flowName, ask) {
  return `*${shown(flowName)}* ${KIND_PROMPTS[ask.kind]} at "${shown(ask.title)}".`
}

function roomFor(ask) {
  return (
    SECTION_MAX_LENGTH -
    headlineOf(WIDEST_FLOW_NAME, ask).length -
    linkTo(ask, OPEN_LABELS.cut).length -
    SECTION_LINE_BREAKS
  )
}

function isShownWhole(ask) {
  return redactSecrets(ask.text) === ask.text && quote(ask.text).length <= roomFor(ask)
}

function openLabelOf(ask, isWhole) {
  if (ask.kind !== FLOW_APPROVAL_BLOCK) return OPEN_LABELS.question

  return isWhole ? OPEN_LABELS.whole : OPEN_LABELS.cut
}

function buildSectionText({ headline, ask, open }) {
  const room = roomFor(ask)
  const quoted = quote(ask.text)
  const body =
    quoted.length > room ? `${quoted.slice(0, room - CUT_MARK.length).replace(CUT_ENTITY_RE, '')}${CUT_MARK}` : quoted

  return `${headline}\n${body}\n${open}`
}

function toButton(askId, { port, label, style }) {
  return {
    type: 'button',
    action_id: `${ANSWER_ACTION_PREFIX}${port}`,
    text: { type: 'plain_text', text: label },
    value: String(askId),
    style,
  }
}

export function buildAskMessage(flow, ask) {
  const headline = headlineOf(flow.name, ask)
  const isWhole = isShownWhole(ask)
  const open = linkTo(ask, openLabelOf(ask, isWhole))
  const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: buildSectionText({ headline, ask, open }) } }]

  if (ask.kind === FLOW_APPROVAL_BLOCK && isWhole) {
    blocks.push({ type: 'actions', elements: ANSWER_BUTTONS.map(choice => toButton(ask.id, choice)) })
  }

  return { text: `${headline}\n${config.publicUrl}${FLOW_ASKS_PATH}/${ask.id}`, blocks }
}

async function findAskOf(client, { askId, slackUserId }) {
  const { user } = await client.users.info({ user: slackUserId })
  const email = user?.profile?.email
  const person = email ? await findUserByEmail(email) : null

  return person ? getFlowAsk(askId, person.id) : null
}

function tellOnlyYou(respond, text) {
  return respond({ response_type: 'ephemeral', replace_original: false, text })
}

async function describeRecorded(ask) {
  const current = (await getFlowAsk(ask.id, ask.userId)) ?? ask
  const said = ANSWERED[current.answer?.port]

  if (said) return `*${shown(ask.flowName)}*: ${said}`

  return findAnswerRefusal(current) ?? ALREADY_ANSWERED
}

async function saveAnswer(ask, port) {
  const answered = await answerFlowAsk(ask.id, ask.userId, ask.isEditable ? { port, text: ask.text } : { port })

  if (!answered) return describeRecorded(ask)

  continueAnsweredRun({ id: ask.runId, flowId: ask.flowId, graph: ask.graph, isTest: ask.isTest })

  return `*${shown(ask.flowName)}*: ${ANSWERED[port]}`
}

async function handleSlackAnswer({ ack, action, body, client, respond }) {
  await ack()

  const port = ANSWER_ACTION_RE.exec(action.action_id)[1]

  try {
    const ask = await findAskOf(client, { askId: Number(action.value), slackUserId: body.user.id })

    if (!ask) return tellOnlyYou(respond, NOT_YOURS)
    if (!ask.answeredAt && !isShownWhole(ask)) return tellOnlyYou(respond, NOT_WHOLE)

    await respond({ replace_original: true, text: await saveAnswer(ask, port) })
  } catch (err) {
    console.error('[flows] Failed to answer a flow question from Slack:', err)
    await tellOnlyYou(respond, FAILED)
  }
}

export function registerFlowAskActions(app) {
  app.action(ANSWER_ACTION_RE, handleSlackAnswer)
}
