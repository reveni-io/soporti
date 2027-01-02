import { FLOW_SPENT_PORT } from '../../../../../constants.js'
import { dataFor, describeData, fieldsOf } from '../../../block-fields.js'
import { describeBackLimit, linesOutOf } from '../../../flow-graph.js'

const NO_BLOCK = { data: [], about: {}, lines: null, basic: [], advanced: [] }

const SPENT_ENDING = 'the run stops and tells you'
const ENDING = 'the flow ends here'
const ANOTHER = 'another at the same time'

const BACK_PREFIX = 'back, '
const CONNECT = 'Connect'
const TO_ANOTHER_BLOCK = 'to another block'

function describeLeaving(prefix, { line, title }) {
  const back = line.max ? ` (${BACK_PREFIX}${describeBackLimit(line.max)})` : ''

  return { line, title, text: `${prefix}${title}${back}` }
}

function describePort(port) {
  if (!port) return null

  const prefix = port.label ? `${port.label}: ` : ''
  const ending = port.id === FLOW_SPENT_PORT ? SPENT_ENDING : ENDING

  return {
    ...port,
    leaving: port.leaving.map(leaving => describeLeaving(prefix, leaving)),
    rest: `${prefix}${port.leaving.length > 0 ? ANOTHER : ending}`,
    connectLabel: port.label ? `${CONNECT} ${port.label} ${TO_ANOTHER_BLOCK}` : `${CONNECT} ${TO_ANOTHER_BLOCK}`,
  }
}

export function useBlockInspectorView(block, graph) {
  if (!block) return NO_BLOCK

  const data = dataFor(block, graph)
  const about = Object.fromEntries(data.map(reference => [reference, describeData(reference, graph.blocks)]))
  const { ports, back, spent } = linesOutOf(block, graph)
  const fields = fieldsOf(block.type)

  return {
    data,
    about,
    lines: { ports: ports.map(describePort), back, spent: describePort(spent) },
    basic: fields.filter(field => !field.isAdvanced),
    advanced: fields.filter(field => field.isAdvanced),
  }
}
