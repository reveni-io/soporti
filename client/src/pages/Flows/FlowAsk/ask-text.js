import { FLOW_AGAIN_PORT, FLOW_NO_PORT, FLOW_YES_PORT } from '../../../constants.js'

const PORT_ANSWERS = {
  [FLOW_YES_PORT]: 'You said yes. The flow goes on through Yes.',
  [FLOW_NO_PORT]: 'You said no. The flow goes on through No.',
  [FLOW_AGAIN_PORT]: 'Back with the agent. It writes another draft with your note, and you get a new notice.',
}

const TEXT_ANSWER = 'The flow goes on with your answer.'
const LATE_ANSWER = 'Nobody answered in time.'
const CLOSED_ANSWER = 'The run ended before anyone answered.'
const STOPPED_ANSWER = 'You stopped the run here. Nothing was written, and the run stays in Runs.'

const ENDS_HERE = 'Nothing comes after, so the flow ends here.'
const FIRST_TRY = 'On the first try.'

export function describeAnswer(answer) {
  if (answer.late) return LATE_ANSWER
  if (answer.closed) return CLOSED_ANSWER
  if (answer.stop) return STOPPED_ANSWER

  return PORT_ANSWERS[answer.port] ?? TEXT_ANSWER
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
