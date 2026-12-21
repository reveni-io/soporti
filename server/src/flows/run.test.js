import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/flow-runs.js', () => ({ createFlowRun: vi.fn(), finishFlowRun: vi.fn() }))
vi.mock('./engine.js', () => ({ runFlowGraph: vi.fn() }))
vi.mock('./executors.js', () => ({ createExecutor: vi.fn() }))

const { createFlowRun, finishFlowRun } = await import('../db/flow-runs.js')
const { runFlowGraph } = await import('./engine.js')
const { createExecutor } = await import('./executors.js')
const { startFlowRun } = await import('./run.js')

const TRIGGER = { id: '48213' }
const FLOW = { id: 3, graph: { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] } }
const RUN = { id: 11, flowId: 3, status: 'running', trigger: TRIGGER }
const STEPS = [{ blockId: 'a', port: 'out', values: TRIGGER }]

describe('startFlowRun', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createFlowRun.mockResolvedValue(RUN)
    finishFlowRun.mockResolvedValue()
    createExecutor.mockReturnValue('execute')
  })

  it('returns the running run and records how it ended', async () => {
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null })

    const { run, finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(run).toEqual(RUN)

    expect(createFlowRun).toHaveBeenCalledWith(3, { status: 'running', trigger: TRIGGER })
    expect(createExecutor).toHaveBeenCalledWith({ userId: 7, trigger: TRIGGER, refs: ['ticket'] })
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, 'execute')
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'done', steps: STEPS, error: null })
  })

  it('records why the flow stopped', async () => {
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: { status: 'stopped', blockId: 'd', reason: 'No tries.' } })

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'stopped', steps: STEPS, error: 'No tries.' })
  })

  it('records a failure when the flow cannot run', async () => {
    runFlowGraph.mockRejectedValue(new Error('Recursion limit reached'))

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'failed', steps: null, error: 'Recursion limit reached' })
  })

  it('logs when the end of the run cannot be stored', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    runFlowGraph.mockRejectedValue(new Error('boom'))
    finishFlowRun.mockRejectedValue(new Error('DB down'))

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to store run 11:', expect.any(Error))
    consoleError.mockRestore()
  })
})
