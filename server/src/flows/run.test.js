import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_WAIT_BLOCK,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
} from '../constants.js'

vi.mock('../db/flow-runs.js', () => {
  return {
    claimAnsweredFlowRun: vi.fn(),
    claimInterruptedFlowRun: vi.fn(),
    releaseFlowRun: vi.fn(),
    renewFlowRunLeases: vi.fn(),
    createFlowRun: vi.fn(),
    createItemFlowRun: vi.fn(),
    finishFlowRun: vi.fn(),
    isFlowRunLive: vi.fn(),
    listInterruptedFlowRuns: vi.fn(),
    waitFlowRun: vi.fn(),
  }
})
vi.mock('../db/flow-asks.js', () => {
  return {
    closeFlowAsks: vi.fn(),
    createFlowAsks: vi.fn(),
    listUntoldFlowAsks: vi.fn(),
    markFlowAnswersUsed: vi.fn(),
    markFlowAskTold: vi.fn(),
    readFlowAnswers: vi.fn(),
  }
})
vi.mock('../db/flows.js', () => ({ findFlowToRun: vi.fn() }))
vi.mock('./checkpointer.js', () => ({ getFlowCheckpointer: vi.fn(), threadOf: runId => `flow-run-${runId}` }))
vi.mock('./engine.js', () => ({ readFlowSteps: vi.fn(), runFlowGraph: vi.fn() }))
vi.mock('./executors.js', () => ({ createExecutor: vi.fn() }))
vi.mock('./notify.js', () => ({ notifyFlowAsk: vi.fn(), notifyFlowEnded: vi.fn() }))

const {
  claimAnsweredFlowRun,
  claimInterruptedFlowRun,
  createFlowRun,
  createItemFlowRun,
  finishFlowRun,
  isFlowRunLive,
  listInterruptedFlowRuns,
  releaseFlowRun,
  renewFlowRunLeases,
  waitFlowRun,
} = await import('../db/flow-runs.js')
const { closeFlowAsks, createFlowAsks, listUntoldFlowAsks, markFlowAnswersUsed, markFlowAskTold, readFlowAnswers } =
  await import('../db/flow-asks.js')
const { findFlowToRun } = await import('../db/flows.js')
const { getFlowCheckpointer } = await import('./checkpointer.js')
const { readFlowSteps, runFlowGraph } = await import('./engine.js')
const { createExecutor } = await import('./executors.js')
const { notifyFlowAsk, notifyFlowEnded } = await import('./notify.js')
const { continueFlowRun, forgetFlowRuns, resumeInterruptedFlowRuns, startFlowRun } = await import('./run.js')

const CHECKPOINTER = { deleteThread: vi.fn() }

const RUN_BROKE =
  'Soporti hit an error of its own while running the flow. Run it again, and if it fails the same way, tell an admin: the server logs say what broke.'
const RUN_GONE = 'The run was stopped, or its flow deleted, before this block.'
const LEASE_RENEW_MS = 30_000

describe('flow runs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createFlowRun.mockResolvedValue({
      id: 11,
      flowId: 3,
      status: FLOW_RUN_RUNNING,
      trigger: { id: '48213' },
      isTest: false,
    })
    getFlowCheckpointer.mockResolvedValue(CHECKPOINTER)
    createExecutor.mockReturnValue('execute')
    claimAnsweredFlowRun.mockResolvedValue(null)
    claimInterruptedFlowRun.mockResolvedValue(true)
    listUntoldFlowAsks.mockResolvedValue([])
    waitFlowRun.mockResolvedValue(true)
    finishFlowRun.mockResolvedValue(true)
    isFlowRunLive.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the running run, records how it ended and clears its saved state', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const createdRun = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false }

    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    const { run, finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(run).toEqual(createdRun)
    expect(createFlowRun).toHaveBeenCalledTimes(1)
    expect(createFlowRun).toHaveBeenCalledWith(3, {
      status: FLOW_RUN_RUNNING,
      trigger,
      graph: flow.graph,
      isTest: false,
      start: null,
    })
    expect(createExecutor).toHaveBeenCalledTimes(1)
    expect(createExecutor).toHaveBeenCalledWith({ userId: 7, trigger, graph: flow.graph, isTest: false })
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(flow.graph, {
      execute: expect.any(Function),
      checkpointer: CHECKPOINTER,
      threadId: 'flow-run-11',
      answers: undefined,
      start: null,
    })
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_DONE, steps, error: null })
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
    expect(notifyFlowEnded).not.toHaveBeenCalled()
  })

  it('claims the item a poll found together with its run, and starts nothing when the item was already claimed', async () => {
    const trigger = { id: '48213' }
    const flow = { id: 3, name: 'Urgent tickets', graph: { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] } }
    const createdRun = { id: 12, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false }

    runFlowGraph.mockResolvedValue({ steps: [], ending: null, asks: [] })
    createItemFlowRun.mockResolvedValueOnce(createdRun).mockResolvedValueOnce(null)

    const started = await startFlowRun(flow, { userId: 7, trigger, itemKey: 'ticket:48213' })

    await started.finished

    expect(started.run).toEqual(createdRun)
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph.mock.calls[0][1].threadId).toBe('flow-run-12')

    const skipped = await startFlowRun(flow, { userId: 7, trigger, itemKey: 'ticket:48213' })

    expect(skipped).toEqual({ run: null, finished: null })
    expect(createItemFlowRun).toHaveBeenCalledTimes(2)
    expect(createItemFlowRun.mock.calls).toEqual([
      [3, 'ticket:48213', { trigger, graph: flow.graph }],
      [3, 'ticket:48213', { trigger, graph: flow.graph }],
    ])
    expect(createFlowRun).not.toHaveBeenCalled()
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
  })

  it('records why the flow stopped', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]

    runFlowGraph.mockResolvedValue({ steps, ending: { status: FLOW_RUN_STOPPED, reason: 'No tries.' }, asks: [] })

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_STOPPED, steps, error: 'No tries.' })
    expect(notifyFlowEnded).toHaveBeenCalledTimes(1)
    expect(notifyFlowEnded).toHaveBeenCalledWith(
      { id: 3, name: 'Urgent tickets', graph: flow.graph, userId: 7 },
      { runId: 11, status: FLOW_RUN_STOPPED, reason: 'No tries.' }
    )
  })

  it('hands a block what it was answered, runs no more blocks once the run is stopped or its flow deleted, and tells nobody about a run that is gone', async () => {
    const trigger = { id: '48213' }
    const approval = { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } }
    const wait = { id: 'w', type: FLOW_WAIT_BLOCK, title: 'Wait a bit', ref: 'wait', values: { time: 'ten_minutes' } }
    const flow = { id: 3, name: 'Urgent tickets', graph: { blocks: [{ id: 'a', ref: 'ticket' }, approval], lines: [] } }
    const executor = vi.fn().mockResolvedValue({ values: {}, port: FLOW_OUT_PORT })
    const resumed = { answer: { port: FLOW_YES_PORT }, asked: { id: 'i1', blockId: 'q' } }

    createExecutor.mockReturnValue(executor)
    runFlowGraph.mockImplementation(async (_graph, { execute }) => {
      const ran = await execute(approval, { ticket: trigger }, resumed)
      isFlowRunLive.mockResolvedValue(false)
      const stopped = await execute(wait, { ticket: trigger })

      return { steps: [ran, stopped], ending: { status: FLOW_RUN_STOPPED, reason: stopped.stop }, asks: [] }
    })
    finishFlowRun.mockResolvedValue(false)

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(executor).toHaveBeenCalledTimes(1)
    expect(executor).toHaveBeenCalledWith(approval, { ticket: trigger }, resumed)
    expect(isFlowRunLive).toHaveBeenCalledTimes(2)
    expect(isFlowRunLive).toHaveBeenCalledWith(11)
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, {
      status: FLOW_RUN_STOPPED,
      steps: [
        { values: {}, port: FLOW_OUT_PORT },
        { values: {}, stop: RUN_GONE },
      ],
      error: RUN_GONE,
    })
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
    expect(notifyFlowEnded).not.toHaveBeenCalled()
  })

  it('keeps the steps a run saved before it broke outside its blocks', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: { id: '48213' } }]

    runFlowGraph.mockRejectedValue(new Error('Recursion limit reached'))
    readFlowSteps.mockResolvedValueOnce(steps)

    const { finished } = await startFlowRun(
      { id: 3, name: 'Urgent tickets', graph },
      { userId: 7, trigger: { id: '48213' } }
    )

    await finished

    expect(readFlowSteps).toHaveBeenCalledTimes(1)
    expect(readFlowSteps).toHaveBeenCalledWith(graph, { checkpointer: CHECKPOINTER, threadId: 'flow-run-11' })
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_FAILED, steps, error: RUN_BROKE })

    consoleError.mockRestore()
  })

  it('records the failure without steps, and logs why, when the steps it saved cannot be read', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }

    runFlowGraph.mockRejectedValue(new Error('Connection lost'))
    readFlowSteps.mockRejectedValueOnce(new Error('DB down'))

    const { finished } = await startFlowRun(
      { id: 3, name: 'Urgent tickets', graph },
      { userId: 7, trigger: { id: '48213' } }
    )

    await finished

    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_FAILED, error: RUN_BROKE })
    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3:', new Error('Connection lost'))
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to read the steps of run 11:', new Error('DB down'))

    consoleError.mockRestore()
  })

  it('records a failure in plain words when the flow cannot run, and logs the error and when its state cannot be cleared', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }

    runFlowGraph.mockRejectedValue(new Error('Recursion limit reached'))
    CHECKPOINTER.deleteThread.mockRejectedValueOnce(new Error('DB down'))

    const { finished } = await startFlowRun(flow, { userId: 7, trigger: { id: '48213' } })

    await finished

    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_FAILED, error: RUN_BROKE })
    expect(notifyFlowEnded).toHaveBeenCalledTimes(1)
    expect(notifyFlowEnded).toHaveBeenCalledWith(
      { id: 3, name: 'Urgent tickets', graph: flow.graph, userId: 7 },
      { runId: 11, status: FLOW_RUN_FAILED, reason: RUN_BROKE }
    )
    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3:', new Error('Recursion limit reached'))
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to clear the saved state of run 11:', 'DB down')

    consoleError.mockRestore()
  })

  it('keeps the steps a run took when it breaks after them, so its runs page shows how far it got', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const ask = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }

    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [ask] })
    createFlowAsks.mockRejectedValueOnce(new Error('DB down'))

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(waitFlowRun).not.toHaveBeenCalled()
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_FAILED, steps, error: RUN_BROKE })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3:', new Error('DB down'))

    consoleError.mockRestore()
  })

  it('records a failed run as failed even when another way of it asks someone', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const ask = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }
    const ending = { status: FLOW_RUN_FAILED, blockId: 'a', reason: '"New tickets" failed: Zendesk is down' }

    runFlowGraph.mockResolvedValue({ steps, ending, asks: [ask] })

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(createFlowAsks).not.toHaveBeenCalled()
    expect(waitFlowRun).not.toHaveBeenCalled()
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_FAILED, steps, error: ending.reason })
    expect(closeFlowAsks).toHaveBeenCalledTimes(1)
    expect(closeFlowAsks).toHaveBeenCalledWith(11)
  })

  it('logs when the end of the run cannot be stored', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }

    runFlowGraph.mockRejectedValue(new Error('boom'))
    finishFlowRun.mockRejectedValue(new Error('DB down'))

    const { finished } = await startFlowRun(flow, { userId: 7, trigger: { id: '48213' } })

    await finished

    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3:', new Error('boom'))
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to store run 11:', expect.any(Error))

    consoleError.mockRestore()
    finishFlowRun.mockReset()
  })

  it('starts a run at the block it is given, with what earlier blocks gave, and keeps that start with the run', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const start = { blockIds: ['q'], steps, outputs: { ticket: trigger } }

    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    const { finished } = await startFlowRun(flow, { userId: 7, trigger, start })

    await finished

    expect(createFlowRun).toHaveBeenCalledTimes(1)
    expect(createFlowRun).toHaveBeenCalledWith(3, {
      status: FLOW_RUN_RUNNING,
      trigger,
      graph: flow.graph,
      isTest: false,
      start,
    })
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(flow.graph, expect.objectContaining({ start, answers: undefined }))
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_DONE, steps, error: null })
  })

  it('waits for who has to answer, tells them, and keeps the state', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const ask = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }
    const created = { id: 21, blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }

    vi.useFakeTimers({ now: new Date('2026-12-21T09:00:00Z'), toFake: ['Date'] })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [ask] })
    listUntoldFlowAsks.mockResolvedValue([created])

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(createFlowAsks).toHaveBeenCalledTimes(1)
    expect(createFlowAsks).toHaveBeenCalledWith([
      {
        runId: 11,
        userId: 9,
        interruptId: 'i1',
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Send it?',
        isEditable: false,
        guard: null,
        expiresAt: new Date('2026-12-21T10:00:00Z'),
      },
    ])
    expect(waitFlowRun).toHaveBeenCalledTimes(1)
    expect(waitFlowRun).toHaveBeenCalledWith(11, { steps })
    expect(listUntoldFlowAsks).toHaveBeenCalledTimes(1)
    expect(listUntoldFlowAsks).toHaveBeenCalledWith(11)
    expect(notifyFlowAsk).toHaveBeenCalledTimes(1)
    expect(notifyFlowAsk).toHaveBeenCalledWith({ id: 3, name: 'Urgent tickets', graph: flow.graph, userId: 7 }, created)
    expect(markFlowAskTold).toHaveBeenCalledTimes(1)
    expect(markFlowAskTold).toHaveBeenCalledWith(21)
    expect(claimAnsweredFlowRun).toHaveBeenCalledTimes(1)
    expect(claimAnsweredFlowRun).toHaveBeenCalledWith(11)
    expect(finishFlowRun).not.toHaveBeenCalled()
    expect(CHECKPOINTER.deleteThread).not.toHaveBeenCalled()
  })

  it('leaves the run waiting for a later poll when an answer that came while it paused cannot be read', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const flow = { id: 3, name: 'Urgent tickets', graph }
    const error = new Error('Connection lost')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    runFlowGraph.mockResolvedValue({
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }],
      ending: null,
      asks: [{ blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }],
    })
    listUntoldFlowAsks.mockResolvedValue([])
    claimAnsweredFlowRun.mockResolvedValue({ id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false })
    findFlowToRun.mockResolvedValue({ ...flow, userId: 7 })
    readFlowAnswers.mockRejectedValue(error)

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(releaseFlowRun).toHaveBeenCalledTimes(1)
    expect(releaseFlowRun).toHaveBeenCalledWith(11)
    expect(finishFlowRun).not.toHaveBeenCalled()
    expect(CHECKPOINTER.deleteThread).not.toHaveBeenCalled()
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledWith(
      '[flows] Failed to go on with run 11 after an answer that came while it paused:',
      error
    )

    logged.mockRestore()
  })

  it('tells whoever answers about a pause stored before a restart, even when the pause was already stored', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const ask = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }
    const stored = { id: 21, blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }

    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [ask] })
    listUntoldFlowAsks.mockResolvedValueOnce([stored]).mockResolvedValueOnce([])

    await (
      await startFlowRun(flow, { userId: 7, trigger })
    ).finished
    await (
      await startFlowRun(flow, { userId: 7, trigger })
    ).finished

    expect(createFlowAsks).toHaveBeenCalledTimes(2)
    expect(createFlowAsks).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({ runId: 11, interruptId: 'i1', blockId: 'q' }),
    ])
    expect(createFlowAsks).toHaveBeenLastCalledWith([
      expect.objectContaining({ runId: 11, interruptId: 'i1', blockId: 'q' }),
    ])
    expect(notifyFlowAsk).toHaveBeenCalledTimes(1)
    expect(notifyFlowAsk).toHaveBeenCalledWith({ id: 3, name: 'Urgent tickets', graph: flow.graph, userId: 7 }, stored)
    expect(markFlowAskTold).toHaveBeenCalledTimes(1)
    expect(markFlowAskTold).toHaveBeenCalledWith(21)
  })

  it('goes on with the answers once someone answers, with the owner of the flow', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]

    claimAnsweredFlowRun.mockResolvedValue({ id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false })
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: FLOW_YES_PORT } })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    await continueFlowRun(11)

    expect(findFlowToRun).toHaveBeenCalledTimes(1)
    expect(findFlowToRun).toHaveBeenCalledWith(3)
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(
      graph,
      expect.objectContaining({ answers: { i1: { port: FLOW_YES_PORT } } })
    )
    expect(markFlowAnswersUsed).toHaveBeenCalledTimes(1)
    expect(markFlowAnswersUsed).toHaveBeenCalledWith(11, ['i1'])
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_DONE, steps, error: null })
  })

  it('leaves the answers unused when the run fails before it takes them', async () => {
    const run = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' }, isTest: false }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }

    claimAnsweredFlowRun.mockResolvedValue(run)
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: FLOW_YES_PORT } })
    runFlowGraph.mockRejectedValue(new Error('Connection lost'))

    await continueFlowRun(11)

    expect(markFlowAnswersUsed).not.toHaveBeenCalled()
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_FAILED, error: RUN_BROKE })
  })

  it('puts a claimed run back to waiting when its answers cannot be read, so a later poll takes it again', async () => {
    const run = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' }, isTest: false }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }

    claimAnsweredFlowRun.mockResolvedValue(run)
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    readFlowAnswers.mockRejectedValue(new Error('Connection lost'))

    await expect(continueFlowRun(11)).rejects.toThrow('Connection lost')

    expect(releaseFlowRun).toHaveBeenCalledTimes(1)
    expect(releaseFlowRun).toHaveBeenCalledWith(11)
    expect(runFlowGraph).not.toHaveBeenCalled()
  })

  it('runs nothing of a claimed run whose flow was deleted meanwhile, and clears its saved state', async () => {
    const run = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' }, isTest: false }

    claimAnsweredFlowRun.mockResolvedValue(run)
    findFlowToRun.mockResolvedValue(null)

    await continueFlowRun(11)

    expect(readFlowAnswers).not.toHaveBeenCalled()
    expect(runFlowGraph).not.toHaveBeenCalled()
    expect(finishFlowRun).not.toHaveBeenCalled()
    expect(releaseFlowRun).not.toHaveBeenCalled()
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
  })

  it('runs nothing of an interrupted run whose flow was deleted, and clears its saved state', async () => {
    listInterruptedFlowRuns.mockResolvedValue([
      { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' }, isTest: false },
    ])
    findFlowToRun.mockResolvedValue(null)

    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(runFlowGraph).not.toHaveBeenCalled()
    expect(finishFlowRun).not.toHaveBeenCalled()
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
  })

  it('goes on with the graph the run started with, even when the flow changed since', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const edited = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }

    claimAnsweredFlowRun.mockResolvedValue({
      id: 11,
      flowId: 3,
      status: FLOW_RUN_RUNNING,
      trigger,
      isTest: false,
      graph,
    })
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph: edited, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: FLOW_YES_PORT } })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    await continueFlowRun(11)

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(
      graph,
      expect.objectContaining({ answers: { i1: { port: FLOW_YES_PORT } } })
    )
    expect(createExecutor).toHaveBeenCalledTimes(1)
    expect(createExecutor).toHaveBeenCalledWith({ userId: 7, trigger, graph, isTest: false })
  })

  it('goes on only with the interrupted runs the caller lets through', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]

    listInterruptedFlowRuns.mockResolvedValue([
      { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false },
      { id: 12, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false },
    ])
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns(run => run.id === 12)
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(resumed.map(({ run }) => run.id)).toEqual([12])
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(graph, expect.objectContaining({ threadId: 'flow-run-12' }))
  })

  it('goes on with the graph of the flow for a run stored without one', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]

    listInterruptedFlowRuns.mockResolvedValue([
      { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false, graph: null },
    ])
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(graph, expect.objectContaining({ threadId: 'flow-run-11' }))
  })

  it('leaves a run alone when there is no answer to go on with or another process took it', async () => {
    await continueFlowRun(11)

    expect(claimAnsweredFlowRun).toHaveBeenCalledTimes(1)
    expect(claimAnsweredFlowRun).toHaveBeenCalledWith(11)
    expect(runFlowGraph).not.toHaveBeenCalled()
    expect(finishFlowRun).not.toHaveBeenCalled()
    expect(releaseFlowRun).not.toHaveBeenCalled()
  })

  it('does not run again a run this process is already running, nor one whose flow is gone', async () => {
    let finishFirst
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]

    runFlowGraph.mockImplementationOnce(() => new Promise(resolve => (finishFirst = resolve)))
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })
    findFlowToRun
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: 3, name: 'Urgent tickets', graph: flow.graph, userId: 7 })
    listInterruptedFlowRuns.mockResolvedValue([
      { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false },
      { id: 12, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false },
      { id: 13, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false },
    ])

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })
    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))
    finishFirst({ steps, ending: null, asks: [] })
    await finished

    expect(runFlowGraph).toHaveBeenCalledTimes(2)
    expect(runFlowGraph.mock.calls.map(([, options]) => options.threadId)).toEqual(['flow-run-11', 'flow-run-13'])
  })

  it('goes on only with the interrupted runs whose lease it takes, so a run another process took is not run twice', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }

    listInterruptedFlowRuns.mockResolvedValue([
      { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false },
      { id: 12, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false },
    ])
    claimInterruptedFlowRun.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps: [], ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(claimInterruptedFlowRun).toHaveBeenCalledTimes(2)
    expect(claimInterruptedFlowRun.mock.calls).toEqual([[11], [12]])
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(graph, expect.objectContaining({ threadId: 'flow-run-12' }))
  })

  it('goes on from the block a run that went on started at, when a restart cut it off before its first save', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const start = { blockIds: ['q'], steps, outputs: { ticket: trigger } }

    listInterruptedFlowRuns.mockResolvedValue([
      { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false, start },
    ])
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(graph, expect.objectContaining({ threadId: 'flow-run-11', start }))
  })

  it('does not resume a run this process is going on with after an answer, even once another caller lost the claim', async () => {
    let giveAnswers
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const run = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false }

    claimAnsweredFlowRun.mockResolvedValueOnce(run).mockResolvedValueOnce(null)
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    readFlowAnswers.mockReturnValueOnce(new Promise(resolve => (giveAnswers = resolve)))
    listInterruptedFlowRuns.mockResolvedValue([run])
    runFlowGraph.mockResolvedValue({ steps: [], ending: null, asks: [] })

    const continuing = continueFlowRun(11)

    await continueFlowRun(11)
    await vi.waitFor(() => expect(readFlowAnswers).toHaveBeenCalledTimes(1))

    const resumed = await resumeInterruptedFlowRuns()

    giveAnswers({ i1: { port: FLOW_YES_PORT } })
    await continuing

    expect(resumed).toEqual([])
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(
      graph,
      expect.objectContaining({ answers: { i1: { port: FLOW_YES_PORT } } })
    )
  })

  it('renews the lease of the runs it is at work on, and stops once none is left', async () => {
    let finishRun
    const trigger = { id: '48213' }
    const flow = { id: 3, name: 'Urgent tickets', graph: { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] } }

    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    runFlowGraph.mockReturnValueOnce(new Promise(resolve => (finishRun = resolve)))

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await vi.advanceTimersByTimeAsync(LEASE_RENEW_MS)

    expect(renewFlowRunLeases).toHaveBeenCalledTimes(1)
    expect(renewFlowRunLeases).toHaveBeenCalledWith([11])

    finishRun({ steps: [], ending: null, asks: [] })
    await finished
    await vi.advanceTimersByTimeAsync(LEASE_RENEW_MS)

    expect(renewFlowRunLeases).toHaveBeenCalledTimes(1)
  })

  it('logs when the lease of the runs at work cannot be renewed, and keeps running them', async () => {
    let finishRun
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const trigger = { id: '48213' }
    const flow = { id: 3, name: 'Urgent tickets', graph: { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] } }

    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    renewFlowRunLeases.mockRejectedValueOnce(new Error('DB down'))
    runFlowGraph.mockReturnValueOnce(new Promise(resolve => (finishRun = resolve)))

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await vi.advanceTimersByTimeAsync(LEASE_RENEW_MS)
    finishRun({ steps: [], ending: null, asks: [] })
    await finished

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to renew the lease of the runs at work:', 'DB down')
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_DONE, steps: [], error: null })

    consoleError.mockRestore()
  })

  it('goes on with the runs a restart interrupted', async () => {
    const trigger = { id: '48213' }
    const graph = {
      blocks: [
        { id: 'a', ref: 'ticket' },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
      ],
      lines: [],
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]

    listInterruptedFlowRuns.mockResolvedValue([{ id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: false }])
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(graph, expect.objectContaining({ threadId: 'flow-run-11' }))
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_DONE, steps, error: null })
  })

  it('closes the questions and clears the saved state of the runs it is given', async () => {
    await forgetFlowRuns([11, 12])

    expect(closeFlowAsks).toHaveBeenCalledTimes(2)
    expect(closeFlowAsks).toHaveBeenCalledWith(11)
    expect(closeFlowAsks).toHaveBeenCalledWith(12)

    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(2)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-12')
  })

  it('clears the asks and the state of a test stopped while it ran, when it reaches a pause', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const ask = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }

    createFlowRun.mockResolvedValue({ id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: true })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [ask] })
    waitFlowRun.mockResolvedValue(false)

    const { finished } = await startFlowRun(flow, { userId: 7, trigger, isTest: true })

    await finished

    expect(waitFlowRun).toHaveBeenCalledTimes(1)
    expect(waitFlowRun).toHaveBeenCalledWith(11, { steps })
    expect(closeFlowAsks).toHaveBeenCalledTimes(1)
    expect(closeFlowAsks).toHaveBeenCalledWith(11)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
    expect(claimAnsweredFlowRun).not.toHaveBeenCalled()
  })

  it('keeps with the question what the guard decided before it was asked, and on which try', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write it', ref: 'draft' },
          {
            id: 'g',
            type: FLOW_GUARD_BLOCK,
            title: 'Legal',
            ref: 'check',
            values: { guard: { id: 'legal', title: 'Legal' } },
          },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: {} },
        ],
        lines: [],
      },
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: trigger },
      { blockId: 'g', port: FLOW_WARN_PORT, values: { warnings: 'Gives a deadline: without its legal basis' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: {} },
      { blockId: 'g', port: FLOW_PASS_PORT, values: { warnings: '' } },
    ]
    const ask = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: true, interruptId: 'i1' }

    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [ask] })
    listUntoldFlowAsks.mockResolvedValue([])

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(createFlowAsks).toHaveBeenCalledTimes(1)
    expect(createFlowAsks).toHaveBeenCalledWith([
      {
        runId: 11,
        userId: 9,
        interruptId: 'i1',
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Send it?',
        isEditable: true,
        guard: { name: 'Legal', passed: true, tries: 2, warnings: 'Gives a deadline: without its legal basis' },
        expiresAt: null,
      },
    ])
  })

  it('waits the time a Wait block says without telling anyone', async () => {
    const trigger = { id: '48213' }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const pause = { blockId: 'w', userId: 7, text: '', isEditable: false, interruptId: 'i2' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
          { id: 'w', type: FLOW_WAIT_BLOCK, title: 'Wait a bit', ref: 'wait', values: { time: 'ten_minutes' } },
        ],
        lines: [],
      },
    }

    vi.useFakeTimers({ now: new Date('2026-12-21T09:00:00Z'), toFake: ['Date'] })
    runFlowGraph.mockResolvedValue({ steps, ending: null, asks: [pause] })

    const { finished } = await startFlowRun(flow, { userId: 7, trigger })

    await finished

    expect(createFlowAsks).toHaveBeenCalledTimes(1)
    expect(createFlowAsks).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: FLOW_WAIT_BLOCK,
        title: 'Wait a bit',
        expiresAt: new Date('2026-12-21T09:10:00Z'),
      }),
    ])
    expect(waitFlowRun).toHaveBeenCalledTimes(1)
    expect(waitFlowRun).toHaveBeenCalledWith(11, { steps })
    expect(notifyFlowAsk).not.toHaveBeenCalled()
  })

  it('runs a test without telling anyone, and gives its asks an hour', async () => {
    const trigger = { id: '48213' }
    const flow = {
      id: 3,
      name: 'Urgent tickets',
      graph: {
        blocks: [
          { id: 'a', ref: 'ticket' },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, title: 'You say yes', ref: 'yes', values: { wait: 'hour' } },
        ],
        lines: [],
      },
    }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }]
    const ask = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }
    const testRun = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger, isTest: true }

    vi.useFakeTimers({ now: new Date('2026-12-21T09:00:00Z'), toFake: ['Date'] })
    createFlowRun.mockResolvedValue(testRun)
    runFlowGraph
      .mockResolvedValueOnce({ steps, ending: null, asks: [ask] })
      .mockResolvedValueOnce({ steps, ending: { status: FLOW_RUN_STOPPED, reason: 'No tries.' }, asks: [] })

    const { finished } = await startFlowRun(flow, { userId: 7, trigger, isTest: true })

    await finished

    claimAnsweredFlowRun.mockResolvedValueOnce(testRun)
    findFlowToRun.mockResolvedValue({ id: 3, name: 'Urgent tickets', graph: flow.graph, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: FLOW_YES_PORT } })

    await continueFlowRun(11)

    expect(createFlowRun).toHaveBeenCalledTimes(1)
    expect(createFlowRun).toHaveBeenCalledWith(3, {
      status: FLOW_RUN_RUNNING,
      trigger,
      graph: flow.graph,
      isTest: true,
      start: null,
    })
    expect(createExecutor).toHaveBeenCalledTimes(2)
    expect(createExecutor).toHaveBeenCalledWith({ userId: 7, trigger, graph: flow.graph, isTest: true })
    expect(createFlowAsks).toHaveBeenCalledTimes(1)
    expect(createFlowAsks).toHaveBeenCalledWith([
      expect.objectContaining({ runId: 11, expiresAt: new Date('2026-12-21T10:00:00Z') }),
    ])
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: FLOW_RUN_STOPPED, steps, error: 'No tries.' })
    expect(listUntoldFlowAsks).not.toHaveBeenCalled()
    expect(notifyFlowAsk).not.toHaveBeenCalled()
    expect(notifyFlowEnded).not.toHaveBeenCalled()
  })
})
