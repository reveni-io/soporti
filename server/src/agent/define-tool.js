import { tool } from '@openai/agents'

const TOOL_ERROR_PREFIX = 'An error occurred while running the tool. Please try again. Error:'
const INVALID_INPUT_ERROR_NAME = 'InvalidToolInputError'

function describeInvalidInput(definition) {
  return `The arguments do not match the parameters of ${definition.name}, so it did not run. Call it again with exactly the parameter names, types and limits of this schema: ${JSON.stringify(definition.parameters)}`
}

function describeToolError(definition, error) {
  if (error.name === INVALID_INPUT_ERROR_NAME) return describeInvalidInput(definition)

  return `${TOOL_ERROR_PREFIX} ${String(error)}`
}

export function defineTool(options) {
  const definition = tool({
    errorFunction: (_context, error) => describeToolError(definition, error),
    ...options,
    parameters: options.parameters.strict(),
  })

  return definition
}
