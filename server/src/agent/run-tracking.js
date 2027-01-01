import { withTrace } from '@openai/agents'
import { currentImpersonator } from '../auth/impersonation.js'
import { recordAgentRun } from '../db/agent-runs.js'
import { extractUsage, sumUsage } from '../llm/usage.js'
import { RUN_STATUS_ERROR, RUN_STATUS_OK } from '../constants.js'
import { toolNames, toolNamesFromResult } from './run-items.js'

const TRACE_NAME = 'Agent workflow'

function traceMetadata(fields) {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([, value]) => value !== undefined && value !== null && String(value).length > 0)
      .map(([key, value]) => [key, String(value)])
  )
}

export function traceAgentRun(
  { sessionId = null, userId = null, question = null, effort = null, details = {} },
  runAgent
) {
  const impersonatedBy = currentImpersonator()?.email

  return withTrace(TRACE_NAME, runAgent, {
    metadata: traceMetadata({ ...details, sessionId, userId, question, effort, impersonatedBy }),
  })
}

export async function trackAgentRun(
  {
    channel,
    subject = null,
    userId = null,
    signal = null,
    failureReason = null,
    nestedUsage = [],
    nestedToolCalls = [],
  },
  runAgent
) {
  const startTime = Date.now()

  let result
  try {
    result = await runAgent()
  } catch (err) {
    if (!signal?.aborted) await recordAgentRun({ channel, status: RUN_STATUS_ERROR, subject, userId })

    throw err
  }

  const durationMs = Date.now() - startTime
  const failure = failureReason?.(result) ?? null
  const usage = sumUsage([extractUsage(result?.state?.usage), ...nestedUsage])

  await recordAgentRun({
    channel,
    status: failure ? RUN_STATUS_ERROR : RUN_STATUS_OK,
    subject,
    userId,
    usage,
    durationMs,
    tools: [...toolNamesFromResult(result), ...toolNames(nestedToolCalls)],
  })

  if (failure) throw Object.assign(new Error(failure), { usage })

  return { result, durationMs, usage }
}
