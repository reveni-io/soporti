const RESPONSE_DONE_EVENT = 'response_done'
const REASONING_ITEM = 'reasoning'
const OUTPUT_TEXT_PART = 'output_text'
const USER_ROLE = 'user'
const ASSISTANT_ROLE = 'assistant'

function isEmptyReply(output) {
  return output.every(item => item.type === REASONING_ITEM)
}

function textOf(item) {
  if (item.role !== ASSISTANT_ROLE || !Array.isArray(item.content)) return ''

  return item.content
    .filter(part => part.type === OUTPUT_TEXT_PART)
    .map(part => part.text)
    .join('')
}

function lastTextOfTurn(input) {
  if (!Array.isArray(input)) return ''

  const turnStart = input.findLastIndex(item => item.role === USER_ROLE)
  const texts = input
    .slice(turnStart + 1)
    .map(textOf)
    .filter(Boolean)

  return texts.at(-1) ?? ''
}

function closingMessage(text) {
  return { type: 'message', role: ASSISTANT_ROLE, status: 'completed', content: [{ type: OUTPUT_TEXT_PART, text }] }
}

function closeEmptyReply(output, input) {
  if (!isEmptyReply(output)) return output

  return [...output, closingMessage(lastTextOfTurn(input))]
}

function closeStreamedReply(event, input) {
  if (event.type !== RESPONSE_DONE_EVENT) return event

  return { ...event, response: { ...event.response, output: closeEmptyReply(event.response.output, input) } }
}

export function withEmptyReplyGuard(model) {
  function getRetryAdvice(args) {
    return model.getRetryAdvice(args)
  }

  async function getResponse(request) {
    const response = await model.getResponse(request)

    return { ...response, output: closeEmptyReply(response.output, request.input) }
  }

  async function* getStreamedResponse(request) {
    for await (const event of model.getStreamedResponse(request)) yield closeStreamedReply(event, request.input)
  }

  return { getRetryAdvice, getResponse, getStreamedResponse }
}
