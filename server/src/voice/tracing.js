import { createGenerationSpan, withTrace } from '@openai/agents'
import { AGENT_CHANNEL_VOICE } from '../constants.js'

const TRACE_NAME = 'Voice'
const ABORT_ERROR = 'AbortError'
const INTERRUPTED_OUTPUT = 'Interrupted before it finished'

function voiceMetadata(userId) {
  const labels = { name: TRACE_NAME, channel: AGENT_CHANNEL_VOICE }

  return userId ? { ...labels, userId: String(userId) } : labels
}

function recordFailure(span, err) {
  if (err.name === ABORT_ERROR) {
    span.spanData.output = INTERRUPTED_OUTPUT
    return
  }

  span.setError({ message: err.message })
}

async function runInSpan(data, call) {
  const span = createGenerationSpan({ data })
  span.start()
  try {
    const { result, output, usage } = await call()
    Object.assign(span.spanData, { output, usage })
    return result
  } catch (err) {
    recordFailure(span, err)
    throw err
  } finally {
    span.end()
  }
}

export function traceVoiceCall({ name, model, userId, input }, call) {
  return withTrace(TRACE_NAME, () => runInSpan({ name, model, input }, call), { metadata: voiceMetadata(userId) })
}
