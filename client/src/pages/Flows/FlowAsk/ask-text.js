import { FLOW_AGAIN_PORT, FLOW_NO_PORT, FLOW_YES_PORT } from '../../../constants.js'

const ANSWERED = {
  [FLOW_YES_PORT]: 'You said yes. The flow goes on through Yes.',
  [FLOW_NO_PORT]: 'You said no. The flow goes on through No.',
  text: 'The flow goes on with your answer.',
  late: 'Nobody answered in time.',
  closed: 'The run ended before anyone answered.',
  [FLOW_AGAIN_PORT]: 'Back with the agent. It writes another draft with your note, and you get a new notice.',
  stop: 'You stopped the run here. Nothing was written, and the run stays in Runs.',
}

const ENDS_HERE = 'Nothing comes after, so the flow ends here.'
const FIRST_TRY = 'On the first try.'

export function describeAnswer(answer) {
  if (answer.late) return ANSWERED.late
  if (answer.closed) return ANSWERED.closed
  if (answer.stop) return ANSWERED.stop

  return ANSWERED[answer.port] ?? ANSWERED.text
}

export function describeNext(next) {
  if (next.length === 0) return ENDS_HERE

  return `It goes on to ${next.map(title => `“${title}”`).join(' and ')} with what you write.`
}

export function describeGuardTries(guard) {
  if (!guard.passed) return `It warns: ${guard.warnings}`
  if (guard.tries === 1) return FIRST_TRY
  if (!guard.warnings) return `On try ${guard.tries}.`

  return `On try ${guard.tries}. Before, it warned: ${guard.warnings}`
}
