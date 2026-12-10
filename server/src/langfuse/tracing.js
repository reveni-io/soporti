import { BatchTraceProcessor, setTraceProcessors } from '@openai/agents'
import { exportSpans } from './client.js'

const MAX_QUEUE_SIZE = 200
const SCHEDULE_DELAY_MS = 1_000
const FLUSH_TIMEOUT_MS = 5_000

let processor = null

export function registerLangfuseTracing() {
  processor = new BatchTraceProcessor(
    { export: exportSpans },
    { maxQueueSize: MAX_QUEUE_SIZE, scheduleDelay: SCHEDULE_DELAY_MS }
  )

  setTraceProcessors([processor])
}

export async function flushLangfuseTracing() {
  if (!processor) return

  let timer
  const timeout = new Promise(resolve => {
    timer = setTimeout(resolve, FLUSH_TIMEOUT_MS)
    timer.unref?.()
  })

  try {
    await Promise.race([processor.forceFlush(), timeout])
  } finally {
    clearTimeout(timer)
  }
}
