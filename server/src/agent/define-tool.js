import { tool } from '@openai/agents'

const TOOL_ERROR_PREFIX = 'An error occurred while running the tool. Please try again. Error:'
const INVALID_INPUT_ERROR_NAME = 'InvalidToolInputError'

function describeInvalidInput(definition) {
  return `The arguments do not match the parameters of ${definition.name}, so it did not run. Call it again with exactly the parameter names, types and limits of this schema: ${JSON.stringify(definition.parameters)}`
}

function isInvalidInput(error) {
  return error.name === INVALID_INPUT_ERROR_NAME
}

function describeToolError(definition, error) {
  if (isInvalidInput(error)) return describeInvalidInput(definition)

  return `${TOOL_ERROR_PREFIX} ${String(error)}`
}

export function defineTool({ onInvalidInput = null, ...options }) {
  const definition = tool({
    errorFunction: (_context, error) => {
      if (isInvalidInput(error)) onInvalidInput?.()

      return describeToolError(definition, error)
    },
    ...options,
    parameters: options.parameters.strict(),
  })

  return definition
}
