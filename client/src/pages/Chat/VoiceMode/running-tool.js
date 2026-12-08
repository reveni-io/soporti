import { describeToolCall } from '../../../common/AgentSteps/tool-steps.js'

export function runningToolLabel(message) {
  if (message?.role !== 'assistant') return null

  const running = message.parts.findLast(part => part.type === 'tool_call' && !part.done)
  return running ? describeToolCall(running).label : null
}
