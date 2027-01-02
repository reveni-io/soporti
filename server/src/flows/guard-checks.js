import { FLOW_GUARD_BLOCK, FLOW_PASS_PORT, FLOW_WARN_PORT } from '../constants.js'
import { checkContent } from '../guards/check.js'
import { listUsableGuards } from '../guards/registry.js'

const DEFAULT_REQUEST = 'Check this text before it goes out.'
const NO_ANSWER_TEXT = 'no answer'

function describeWarnings(review) {
  return review.rows
    .filter(row => row.flagged || row.unsure)
    .map(row => `${row.question}: ${row.answer ?? NO_ANSWER_TEXT}`)
    .join('\n')
}

export async function checkWithGuard(block, run) {
  const text = run.fill(block.values.text)
  const picked = block.values.guard
  const guard = (await listUsableGuards()).find(candidate => candidate.id === picked.id)

  if (!guard) {
    throw new Error(
      `The ${picked.title} guard cannot check anything: it is gone, it has no questions, or Jev is not set up.`
    )
  }

  const result = await checkContent(guard, { request: run.trigger.body?.trim() || DEFAULT_REQUEST, content: text })

  if (!result.review) throw new Error(`The ${picked.title} guard could not check the text: ${result.reason}.`)

  const isClean = result.warnings === 0

  return {
    values: { warnings: describeWarnings(result.review) },
    port: isClean ? FLOW_PASS_PORT : FLOW_WARN_PORT,
    got: text,
  }
}

export function summarizeGuardChecks(graph, steps) {
  const guards = new Map(graph.blocks.filter(block => block.type === FLOW_GUARD_BLOCK).map(block => [block.id, block]))
  const checks = (steps ?? []).filter(step => guards.has(step.blockId) && step.port)
  const last = checks.at(-1)

  if (!last) return null

  const tries = checks.filter(step => step.blockId === last.blockId)
  const warned = tries.findLast(step => step.port !== FLOW_PASS_PORT)

  return {
    name: guards.get(last.blockId).values.guard?.title ?? '',
    passed: last.port === FLOW_PASS_PORT,
    tries: tries.length,
    warnings: warned?.values.warnings ?? '',
  }
}
