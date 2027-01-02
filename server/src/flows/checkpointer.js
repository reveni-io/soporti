import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import { getDb } from '../db/index.js'

const SCHEMA = 'langgraph'
const THREAD_PREFIX = 'flow-run-'

let ready = null

async function setUp() {
  const saver = new PostgresSaver(getDb().$client, undefined, { schema: SCHEMA })

  await saver.setup()

  return saver
}

export function getFlowCheckpointer() {
  ready ??= setUp().catch(err => {
    ready = null
    throw err
  })

  return ready
}

export function threadOf(runId) {
  return `${THREAD_PREFIX}${runId}`
}
