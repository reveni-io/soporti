import { Agent, run } from '@openai/agents'
import config from '../config.js'
import { cacheBreakpoint, resolveModelForAgent } from '../llm/model.js'
import { traceAgentRun, trackAgentRun } from '../agent/run-tracking.js'
import {
  LLM_CHANNEL_REVIEW,
  AGENT_CHANNEL_PR_MENTION,
  AGENT_RUN_TRACING,
  TOOL_NOT_FOUND_BEHAVIOR,
} from '../constants.js'
import { buildDataTools, buildDiffTools, buildInput, buildRepoTools } from './agent.js'
import { inline } from './context.js'
import { buildMentionInstructions } from './prompt.js'

const MAX_PR_BODY_CHARS = 4000
const MAX_COMMENT_CHARS = 2000
const MAX_THREAD_COMMENTS = 30

export async function createMentionAgent(repoFullName, { rootPath = null, context = null } = {}) {
  const { model, modelSettings } = await resolveModelForAgent({ channel: LLM_CHANNEL_REVIEW })

  return new Agent({
    name: 'Soporti Mention Responder',
    model,
    instructions: buildMentionInstructions(repoFullName),
    tools: [...buildRepoTools(repoFullName, rootPath), ...buildContextTools(context), ...(await buildDataTools())],
    modelSettings,
  })
}

function buildContextTools(context) {
  if (!context) return []

  const { changedFiles, history, rootPath, diffBaseSha, sharedContext } = context
  const { tools } = buildDiffTools({
    files: changedFiles,
    changes: history?.changes ?? null,
    rootPath,
    diffBaseSha,
    inlinedPaths: sharedContext.inlinedPaths,
  })

  return tools
}

export function buildMentionInput({ mention, pr, thread = [], context = null }, breakpoint = {}) {
  const sharedContext = context?.sharedContext ?? { text: renderPullRequest(mention, pr) }

  return buildInput({ sharedContext, task: renderMention({ mention, pr, thread }) }, breakpoint)
}

function renderPullRequest(mention, pr) {
  const details = [
    `Repository: ${mention.repoFullName}`,
    `PR author: ${inline(pr?.user?.login)}`,
    `Base: ${pr?.base?.ref ?? ''} ← head ${pr?.head?.ref ?? ''} (${pr?.head?.sha ?? ''})`,
  ].join('\n')
  const body = (pr?.body ?? '').trim()

  return [
    `# Pull Request #${mention.prNumber} — ${inline(pr?.title)}`,
    details,
    `## PR description\n\n${body ? body.slice(0, MAX_PR_BODY_CHARS) : '(no description)'}`,
  ].join('\n\n')
}

function renderMention({ mention, pr, thread }) {
  const parts = [`# Mention on Pull Request #${mention.prNumber}\n\nPR state: ${pr?.state ?? 'unknown'}`]

  if (mention.channel === 'review_thread') {
    const location = `File: ${inline(mention.path)}${mention.line ? `, line ${mention.line}` : ''}`
    parts.push(
      `## Review thread location\n\n${location}\n\n\`\`\`diff\n${(mention.diffHunk ?? '').slice(0, MAX_COMMENT_CHARS)}\n\`\`\``
    )
  }

  const comments = thread.slice(-MAX_THREAD_COMMENTS)
  if (comments.length > 0) {
    const rendered = comments
      .map(c => `**@${inline(c.user?.login)}**:\n${(c.body ?? '').slice(0, MAX_COMMENT_CHARS)}`)
      .join('\n\n---\n\n')
    parts.push(`## Conversation so far (oldest first)\n\n${rendered}`)
  }

  parts.push(
    `## The mention to answer\n\n**@${inline(mention.commentAuthor)}** mentioned you:\n${mention.commentBody.slice(0, MAX_COMMENT_CHARS)}\n\nWrite your reply to this comment now.`
  )

  return parts.join('\n\n')
}

export async function runMentionAgent({ mention, pr, thread, rootPath = null, context = null }) {
  const [agent, breakpoint] = await Promise.all([
    createMentionAgent(mention.repoFullName, { rootPath, context }),
    cacheBreakpoint({ channel: LLM_CHANNEL_REVIEW }),
  ])
  const input = buildMentionInput({ mention, pr, thread, context }, breakpoint)
  const subject = `${mention.repoFullName}#${mention.prNumber}`

  const trace = { sessionId: subject, question: mention.commentBody }
  const { result } = await trackAgentRun({ channel: AGENT_CHANNEL_PR_MENTION, subject }, () =>
    traceAgentRun(trace, () =>
      run(agent, input, {
        maxTurns: config.agent.maxIterations,
        toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
        tracing: AGENT_RUN_TRACING,
      })
    )
  )

  return result.finalOutput
}
