import { run } from '@openai/agents'

const RAW_MODEL_EVENT = 'raw_model_stream_event'
const PREAMBLE_EVENT_TYPES = new Set(['response_started', 'stream-start', 'response-metadata'])

function isAnswerEvent(event) {
  if (event.type !== RAW_MODEL_EVENT) return false

  return !PREAMBLE_EVENT_TYPES.has(event.data.event?.type ?? event.data.type)
}

function watchAnswerStart(onAnswerStart) {
  let hasStarted = false

  return new WritableStream({
    write(event) {
      if (hasStarted || !onAnswerStart || !isAnswerEvent(event)) return

      hasStarted = true
      onAnswerStart()
    },
  })
}

export async function runStreamed(agent, input, { onAnswerStart = null, ...options }) {
  const result = await run(agent, input, { ...options, stream: true })

  await result.toStream().pipeTo(watchAnswerStart(onAnswerStart))
  await result.completed
  options.signal?.throwIfAborted()

  return result
}
