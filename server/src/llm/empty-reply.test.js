import { describe, it, expect, vi } from 'vitest'
import { withEmptyReplyGuard } from './empty-reply.js'

const USAGE = { inputTokens: 10, outputTokens: 1, totalTokens: 11 }
const QUESTION = { role: 'user', content: 'Report the pending emails.' }
const SAVE_MEMORY_CALL = { type: 'function_call', callId: 'call_2', name: 'save_memory', arguments: '{}' }
const SAVE_MEMORY_RESULT = { type: 'function_call_result', callId: 'call_2', name: 'save_memory', output: 'Saved.' }

function assistantText(text) {
  return { type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text }] }
}

async function* eventsOf(events) {
  yield* events
}

async function collect(stream) {
  const events = []
  for await (const event of stream) events.push(event)

  return events
}

describe('withEmptyReplyGuard', () => {
  it('passes a reply that calls a tool through unchanged', async () => {
    const output = [assistantText('Saving it.'), SAVE_MEMORY_CALL]
    const model = { getResponse: vi.fn().mockResolvedValue({ responseId: 'r1', usage: USAGE, output }) }
    const request = { input: [QUESTION] }

    const response = await withEmptyReplyGuard(model).getResponse(request)

    expect(model.getResponse).toHaveBeenCalledTimes(1)
    expect(model.getResponse).toHaveBeenCalledWith(request)
    expect(response).toEqual({ responseId: 'r1', usage: USAGE, output })
  })

  it('ends an empty reply with the last text the model wrote in this turn', async () => {
    const model = { getResponse: vi.fn().mockResolvedValue({ responseId: 'r3', usage: USAGE, output: [] }) }
    const input = [
      QUESTION,
      assistantText('Searching the inbox.'),
      { type: 'function_call', callId: 'call_1', name: 'search_gmail_messages', arguments: '{}' },
      { type: 'function_call_result', callId: 'call_1', name: 'search_gmail_messages', output: '[]' },
      assistantText('The report.'),
      SAVE_MEMORY_CALL,
      SAVE_MEMORY_RESULT,
    ]

    const response = await withEmptyReplyGuard(model).getResponse({ input })

    expect(response).toEqual({ responseId: 'r3', usage: USAGE, output: [assistantText('The report.')] })
  })

  it('never reuses the answer of an earlier turn', async () => {
    const model = { getResponse: vi.fn().mockResolvedValue({ responseId: 'r2', usage: USAGE, output: [] }) }
    const input = [
      QUESTION,
      assistantText('The first report.'),
      { role: 'user', content: 'Again.' },
      SAVE_MEMORY_CALL,
      SAVE_MEMORY_RESULT,
    ]

    const response = await withEmptyReplyGuard(model).getResponse({ input })

    expect(response.output).toEqual([assistantText('')])
  })

  it('closes with an empty text when the input is a plain question', async () => {
    const model = { getResponse: vi.fn().mockResolvedValue({ responseId: 'r1', usage: USAGE, output: [] }) }

    const response = await withEmptyReplyGuard(model).getResponse({ input: 'Report the pending emails.' })

    expect(response.output).toEqual([assistantText('')])
  })

  it('keeps the reasoning of an empty reply before the closing message', async () => {
    const reasoning = { type: 'reasoning', content: [], providerData: { signature: 'sig-1' } }
    const model = { getResponse: vi.fn().mockResolvedValue({ responseId: 'r2', usage: USAGE, output: [reasoning] }) }
    const input = [QUESTION, assistantText('The report.'), SAVE_MEMORY_CALL, SAVE_MEMORY_RESULT]

    const response = await withEmptyReplyGuard(model).getResponse({ input })

    expect(response.output).toEqual([reasoning, assistantText('The report.')])
  })

  it('closes an empty streamed reply in its final event and passes every other event through', async () => {
    const started = { type: 'response_started' }
    const done = { type: 'response_done', response: { id: 'r2', usage: USAGE, output: [] } }
    const model = { getStreamedResponse: vi.fn(() => eventsOf([started, done])) }
    const request = { input: [QUESTION, assistantText('The report.'), SAVE_MEMORY_CALL, SAVE_MEMORY_RESULT] }

    const events = await collect(withEmptyReplyGuard(model).getStreamedResponse(request))

    expect(model.getStreamedResponse).toHaveBeenCalledTimes(1)
    expect(model.getStreamedResponse).toHaveBeenCalledWith(request)
    expect(events).toEqual([
      started,
      { type: 'response_done', response: { id: 'r2', usage: USAGE, output: [assistantText('The report.')] } },
    ])
  })

  it('leaves a streamed reply with text untouched', async () => {
    const delta = { type: 'output_text_delta', delta: 'Done.' }
    const done = { type: 'response_done', response: { id: 'r1', usage: USAGE, output: [assistantText('Done.')] } }
    const model = { getStreamedResponse: vi.fn(() => eventsOf([delta, done])) }

    const events = await collect(withEmptyReplyGuard(model).getStreamedResponse({ input: [QUESTION] }))

    expect(events).toEqual([delta, done])
  })

  it('asks the wrapped model whether a failed call is worth retrying', () => {
    const advice = { suggested: false, reason: 'Bad request.' }
    const model = { getRetryAdvice: vi.fn().mockReturnValue(advice) }
    const args = { error: new Error('Bad request.'), attempt: 1 }

    expect(withEmptyReplyGuard(model).getRetryAdvice(args)).toBe(advice)
    expect(model.getRetryAdvice).toHaveBeenCalledTimes(1)
    expect(model.getRetryAdvice).toHaveBeenCalledWith(args)
  })
})
