import { tool } from '@openai/agents'

const TOOL_ERROR_PREFIX = 'An error occurred while running the tool. Please try again. Error:'

function describeToolError(_context, error) {
  return `${TOOL_ERROR_PREFIX} ${String(error)}`
}

export function defineTool(options) {
  return tool({ errorFunction: describeToolError, ...options })
}
