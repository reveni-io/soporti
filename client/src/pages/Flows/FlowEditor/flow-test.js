import { formatValues, runStatus } from '../FlowRuns/run-summary.js'
import { isTestLive } from './hooks/useFlowTest/useFlowTest.js'

const SENDER_TYPES = new Set(['slack_message', 'zendesk_note'])
const IDLE = 'A test uses sample data and sends nothing.'
const REACHED_END = 'The test reached the end. Pick a block to see what it gave.'

export function markTest(test) {
  if (!test) return null

  const steps = test.run.steps ?? []
  const blocks = Object.fromEntries(steps.map(step => [step.blockId, step.error ? 'failed' : 'done']))
  const ports = new Set(steps.filter(step => step.port).map(step => `${step.blockId}:${step.port}`))

  if (test.ask) blocks[test.ask.blockId] = 'waiting'

  return { blocks, ports }
}

export function lastStepOf(test, blockId) {
  return test?.run.steps?.findLast(step => step.blockId === blockId) ?? null
}

export function describeTestStep(step, block) {
  if (step.error) return `Failed: ${step.error}`
  if (SENDER_TYPES.has(block.type)) return `Not sent, this is a test.\n\n${step.values.text}`

  return formatValues(step.values)
}

export function describeTest(test) {
  if (!test) return IDLE
  if (test.ask) return `Stopped at “${test.ask.title}”. Answer on the right to go on.`
  if (isTestLive(test)) return 'Testing…'
  if (test.run.status === 'done') return REACHED_END

  return runStatus(test.run).label
}
