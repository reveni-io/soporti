import { z } from 'zod'
import { Agent } from '@openai/agents'
import { isChannelConfigured, resolveModelForAgent } from '../llm/model.js'
import { runStreamed } from '../agent/run-streamed.js'
import { traceAgentRun, trackAgentRun } from '../agent/run-tracking.js'
import { claimUnreadReply, loadReplyConversation, saveReplyDecision } from '../db/pr-review-finding-replies.js'
import { mapWithConcurrency } from './concurrency.js'
import { fenced, inline } from './context.js'
import { REPLY_READER_INSTRUCTIONS } from './prompt.js'
import {
  AGENT_CHANNEL_PR_REVIEW_REPLY,
  AGENT_RUN_TRACING,
  LLM_CHANNEL_REVIEW,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_FIXED,
  TOOL_NOT_FOUND_BEHAVIOR,
} from '../constants.js'

const AGENT_NAME = 'Soporti Reply Reader'
const NO_DECISION = 'none'
const READ_EFFORT = 'low'
const READ_MAX_TURNS = 1
const READ_TIMEOUT_MS = 60_000
const READ_LEASE_MS = 5 * 60_000
const READS_PER_ROUND = 20
const MAX_PARALLEL_READS = 2
const MAX_FINDING_CHARS = 4000
const MAX_REPLY_CHARS = 2000
const NO_EARLIER_REPLIES = 'None.'
const NO_OUTPUT_ERROR = 'The reply reader returned no decision.'
const ROUND_SLOTS = Array.from({ length: READS_PER_ROUND })

const DECISION_SCHEMA = z.object({ decision: z.enum([REVIEW_ANSWER_FIXED, REVIEW_ANSWER_DECLINED, NO_DECISION]) })

let reading = null
let isAnotherRoundWanted = false

function clip(text, limit) {
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

function renderReply({ author, body }) {
  return `@${inline(author)}:\n\n${fenced(clip(body, MAX_REPLY_CHARS))}`
}

function buildInput({ finding, earlier }, reply) {
  const earlierReplies = earlier.length > 0 ? earlier.map(renderReply).join('\n\n') : NO_EARLIER_REPLIES

  return [
    `## Finding\n\n${fenced(clip(`${finding.title}\n\n${finding.body}`, MAX_FINDING_CHARS))}`,
    `## Earlier replies\n\n${earlierReplies}`,
    `## Reply to decide on\n\n${renderReply(reply)}`,
  ].join('\n\n')
}

function describeMissingDecision(runResult) {
  return runResult?.finalOutput?.decision ? null : NO_OUTPUT_ERROR
}

async function decide(reply, conversation) {
  const { repoFullName, prNumber } = conversation.finding
  const subject = `${repoFullName}#${prNumber}`
  const { model, modelSettings } = await resolveModelForAgent({ channel: LLM_CHANNEL_REVIEW, effort: READ_EFFORT })
  const agent = new Agent({
    name: AGENT_NAME,
    model,
    instructions: REPLY_READER_INSTRUCTIONS,
    outputType: DECISION_SCHEMA,
    modelSettings,
  })
  const tracking = { channel: AGENT_CHANNEL_PR_REVIEW_REPLY, subject, failureReason: describeMissingDecision }
  const trace = { sessionId: subject, question: `${AGENT_NAME} on ${subject}`, effort: READ_EFFORT }

  const { result } = await trackAgentRun(tracking, () => {
    return traceAgentRun(trace, () => {
      return runStreamed(agent, buildInput(conversation, reply), {
        maxTurns: READ_MAX_TURNS,
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
        toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
        tracing: AGENT_RUN_TRACING,
      })
    })
  })

  return result.finalOutput.decision
}

async function readReply(reply, logger) {
  try {
    const conversation = await loadReplyConversation(reply)
    const decision = await decide(reply, conversation)

    await saveReplyDecision(reply, decision)
  } catch (err) {
    logger.warn(
      `[review] Could not read the reply ${reply.githubCommentId}; reading it on the next round (${err.message})`
    )
  }
}

async function claimNextReply(round) {
  try {
    return await claimUnreadReply(new Date(Date.now() - READ_LEASE_MS))
  } catch (err) {
    round.error ??= err

    return null
  }
}

async function readNextReply(round, logger) {
  if (round.isDone) return

  const reply = await claimNextReply(round)

  if (!reply) {
    round.isDone = true
    return
  }

  await readReply(reply, logger)
}

async function readClaimedReplies(logger) {
  const round = { isDone: false, error: null }

  await mapWithConcurrency(ROUND_SLOTS, MAX_PARALLEL_READS, () => readNextReply(round, logger))

  if (round.error) throw round.error
}

async function readRound(logger) {
  try {
    if (!(await isChannelConfigured(LLM_CHANNEL_REVIEW))) return

    await readClaimedReplies(logger)
  } catch (err) {
    logger.error('[review] Failed to read the replies to the findings:', err)
  }
}

async function readWantedRounds(logger) {
  do {
    isAnotherRoundWanted = false
    await readRound(logger)
  } while (isAnotherRoundWanted)
}

export function readUnreadReplies({ logger = console } = {}) {
  if (reading) {
    isAnotherRoundWanted = true
    return reading
  }

  reading = readWantedRounds(logger).finally(() => {
    reading = null
  })

  return reading
}
