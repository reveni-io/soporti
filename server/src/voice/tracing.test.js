import { describe, it, expect, vi, beforeEach } from 'vitest'

const spans = []
const createGenerationSpan = vi.fn(({ data }) => {
  const span = { spanData: { type: 'generation', ...data }, start: vi.fn(), end: vi.fn(), setError: vi.fn() }
  spans.push(span)
  return span
})
const withTrace = vi.fn((_name, run) => run())
vi.mock('@openai/agents', () => ({ createGenerationSpan, withTrace }))

const { traceVoiceCall } = await import('./tracing.js')

const SPAN = { name: 'Voice speech', model: 'gpt-realtime-2.1-mini', userId: 7, input: 'Hola.' }

beforeEach(() => {
  vi.clearAllMocks()
  spans.length = 0
})

describe('traceVoiceCall', () => {
  it('records the call in its own trace, named and tagged with its channel and user, with its output and usage', async () => {
    const result = await traceVoiceCall(SPAN, async () => ({
      result: 'done',
      output: '1.2 s of speech',
      usage: { input_tokens: 3 },
    }))

    expect(result).toBe('done')
    expect(withTrace).toHaveBeenCalledTimes(1)
    expect(withTrace).toHaveBeenCalledWith('Voice', expect.any(Function), {
      metadata: { name: 'Voice', channel: 'voice', userId: '7' },
    })
    expect(createGenerationSpan).toHaveBeenCalledWith({
      data: { name: 'Voice speech', model: 'gpt-realtime-2.1-mini', input: 'Hola.' },
    })
    expect(spans[0].spanData).toMatchObject({ output: '1.2 s of speech', usage: { input_tokens: 3 } })
    expect(spans[0].start).toHaveBeenCalledTimes(1)
    expect(spans[0].end).toHaveBeenCalledTimes(1)
  })

  it('marks the call as failed with the reason and still ends it', async () => {
    const failure = new Error('OpenAI could not read the answer aloud: rate_limit_exceeded.')

    await expect(traceVoiceCall({ ...SPAN, userId: null }, () => Promise.reject(failure))).rejects.toBe(failure)

    expect(withTrace).toHaveBeenCalledWith('Voice', expect.any(Function), {
      metadata: { name: 'Voice', channel: 'voice' },
    })
    expect(spans[0].setError).toHaveBeenCalledWith({ message: failure.message })
    expect(spans[0].end).toHaveBeenCalledTimes(1)
  })

  it('records an interruption as such rather than as an error', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })

    await expect(traceVoiceCall(SPAN, () => Promise.reject(abort))).rejects.toBe(abort)

    expect(spans[0].setError).not.toHaveBeenCalled()
    expect(spans[0].spanData.output).toBe('Interrupted before it finished')
  })
})
