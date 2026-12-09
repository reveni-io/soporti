import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({ run: vi.fn() }))

const { run } = await import('@openai/agents')
const { runStreamed } = await import('./run-streamed.js')

const AGENT = { name: 'Video composer' }
const INPUT = [{ role: 'user', content: 'Compose the video.' }]

function streamedResult({ events = [], error = null } = {}) {
  const read = []
  const stream = new ReadableStream({
    start(controller) {
      events.forEach(event => controller.enqueue(event))
      if (error) {
        controller.error(error)
        return
      }
      controller.close()
    },
  })
  const completed = error ? Promise.reject(error) : Promise.resolve()
  completed.catch(() => {})

  return {
    read,
    result: {
      finalOutput: 'Done.',
      completed,
      toStream: () => {
        return stream.pipeThrough(
          new TransformStream({
            transform(event, controller) {
              read.push(event)
              controller.enqueue(event)
            },
          })
        )
      },
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('runStreamed', () => {
  it('runs the agent as a stream and returns the result once every event is read', async () => {
    const { result, read } = streamedResult({ events: [{ type: 'raw_model_stream_event' }, { type: 'agent_end' }] })
    run.mockResolvedValue(result)
    const { signal } = new AbortController()

    const output = await runStreamed(AGENT, INPUT, { maxTurns: 300, signal })

    expect(output.finalOutput).toBe('Done.')
    expect(read).toEqual([{ type: 'raw_model_stream_event' }, { type: 'agent_end' }])
    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith(AGENT, INPUT, { maxTurns: 300, signal, stream: true })
  })

  it('calls onAnswerStart once, at the first model event past the stream preamble, and never passes it to the run', async () => {
    const onAnswerStart = vi.fn()
    const events = [
      { type: 'agent_updated_stream_event' },
      { type: 'raw_model_stream_event', data: { type: 'response_started' } },
      { type: 'raw_model_stream_event', data: { type: 'model', event: { type: 'stream-start' } } },
      { type: 'raw_model_stream_event', data: { type: 'model', event: { type: 'response-metadata' } } },
    ]
    const answer = [
      { type: 'raw_model_stream_event', data: { type: 'model', event: { type: 'reasoning-start' } } },
      { type: 'raw_model_stream_event', data: { type: 'output_text_delta', delta: '{' } },
    ]
    run.mockResolvedValue(streamedResult({ events: [...events, ...answer] }).result)

    await runStreamed(AGENT, INPUT, { maxTurns: 15, onAnswerStart })

    expect(onAnswerStart).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith(AGENT, INPUT, { maxTurns: 15, stream: true })
  })

  it('never calls onAnswerStart when the model did not start answering', async () => {
    const onAnswerStart = vi.fn()
    const preamble = [{ type: 'raw_model_stream_event', data: { type: 'response_started' } }]
    run.mockResolvedValue(streamedResult({ events: preamble }).result)

    await runStreamed(AGENT, INPUT, { onAnswerStart })

    expect(onAnswerStart).not.toHaveBeenCalled()
  })

  it('rejects with the error that ended the run', async () => {
    const error = new Error('Cannot connect to API: other side closed')
    run.mockResolvedValue(streamedResult({ error }).result)

    await expect(runStreamed(AGENT, INPUT, { maxTurns: 300 })).rejects.toBe(error)
  })

  it('rejects with the abort reason when the run was cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    run.mockResolvedValue(streamedResult().result)

    await expect(runStreamed(AGENT, INPUT, { signal: controller.signal })).rejects.toThrow('This operation was aborted')
  })
})
