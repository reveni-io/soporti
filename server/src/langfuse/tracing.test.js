import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'

const setTraceProcessors = vi.fn()
vi.mock('@openai/agents', async importOriginal => ({ ...(await importOriginal()), setTraceProcessors }))

const exportSpans = vi.fn().mockResolvedValue(undefined)
vi.mock('./client.js', () => ({ exportSpans }))

const { Span } = await import('@openai/agents')
const { registerLangfuseTracing, flushLangfuseTracing } = await import('./tracing.js')

function registeredProcessor() {
  return setTraceProcessors.mock.calls[0][0][0]
}

function endSpan(processor, index) {
  const span = new Span({ traceId: 'trace_1', data: { type: 'agent', name: `Soporti ${index}` } }, processor)
  span.start()
  span.end()

  return span
}

beforeAll(() => {
  registerLangfuseTracing()
})

beforeEach(() => {
  exportSpans.mockClear()
})

describe('registerLangfuseTracing', () => {
  it('replaces every trace processor with one that hands finished spans to the Langfuse exporter', async () => {
    expect(setTraceProcessors).toHaveBeenCalledTimes(1)
    expect(setTraceProcessors.mock.calls[0][0]).toHaveLength(1)

    const processor = registeredProcessor()
    const span = endSpan(processor, 0)
    await processor.forceFlush()

    expect(exportSpans).toHaveBeenCalledTimes(1)
    expect(exportSpans.mock.calls[0][0]).toEqual([span])
  })
})

describe('flushLangfuseTracing', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('flushes the spans still buffered', async () => {
    const processor = registeredProcessor()
    const span = endSpan(processor, 1)

    await flushLangfuseTracing()

    expect(exportSpans).toHaveBeenCalledTimes(1)
    expect(exportSpans.mock.calls[0][0]).toEqual([span])
  })

  it('stops waiting for a flush after five seconds', async () => {
    vi.useFakeTimers()
    vi.spyOn(registeredProcessor(), 'forceFlush').mockReturnValue(new Promise(() => {}))
    let settled = false
    const flushing = flushLangfuseTracing().then(() => {
      settled = true
    })

    await vi.advanceTimersByTimeAsync(4_999)
    expect(settled).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    await flushing

    expect(settled).toBe(true)
  })
})
