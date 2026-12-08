import { createGenerationSpan, withTrace } from '@openai/agents'

const TRACE_NAME = 'Voice'
const ABORT_ERROR = 'AbortError'
const INTERRUPTED_OUTPUT = 'Interrupted before it finished'

function userMetadata(userId) {
  return userId ? { userId: String(userId) } : {}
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
  return withTrace(TRACE_NAME, () => runInSpan({ name, model, input }, call), { metadata: userMetadata(userId) })
}
