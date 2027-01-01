import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/flow-runs.js', () => ({
  claimAnsweredFlowRun: vi.fn(),
  releaseFlowRun: vi.fn(),
  createFlowRun: vi.fn(),
  finishFlowRun: vi.fn(),
  isFlowRunLive: vi.fn(),
  listInterruptedFlowRuns: vi.fn(),
  waitFlowRun: vi.fn(),
}))
vi.mock('../db/flow-asks.js', () => ({
  closeFlowAsks: vi.fn(),
  createFlowAsks: vi.fn(),
  listUntoldFlowAsks: vi.fn(),
  markFlowAnswersUsed: vi.fn(),
  markFlowAskTold: vi.fn(),
  readFlowAnswers: vi.fn(),
}))
vi.mock('../db/flows.js', () => ({ findFlowToRun: vi.fn() }))
vi.mock('./checkpointer.js', () => ({ getFlowCheckpointer: vi.fn(), threadOf: runId => `flow-run-${runId}` }))
vi.mock('./engine.js', () => ({ runFlowGraph: vi.fn() }))
vi.mock('./executors.js', () => ({ createExecutor: vi.fn() }))
vi.mock('./notify.js', () => ({ notifyFlowAsk: vi.fn(), notifyFlowEnded: vi.fn() }))

const {
  claimAnsweredFlowRun,
  createFlowRun,
  finishFlowRun,
  isFlowRunLive,
  listInterruptedFlowRuns,
  releaseFlowRun,
  waitFlowRun,
} = await import('../db/flow-runs.js')
const { closeFlowAsks, createFlowAsks, listUntoldFlowAsks, markFlowAnswersUsed, markFlowAskTold, readFlowAnswers } =
  await import('../db/flow-asks.js')
const { findFlowToRun } = await import('../db/flows.js')
const { getFlowCheckpointer } = await import('./checkpointer.js')
const { runFlowGraph } = await import('./engine.js')
const { createExecutor } = await import('./executors.js')
const { notifyFlowAsk, notifyFlowEnded } = await import('./notify.js')
const { continueFlowRun, forgetFlowRuns, resumeInterruptedFlowRuns, startFlowRun } = await import('./run.js')

const TRIGGER = { id: '48213' }
const APPROVAL = { id: 'q', type: 'approval', title: 'You say yes', ref: 'yes', values: { wait: 'hour' } }
const FLOW = { id: 3, name: 'Urgent tickets', graph: { blocks: [{ id: 'a', ref: 'ticket' }, APPROVAL], lines: [] } }
const RUN = { id: 11, flowId: 3, status: 'running', trigger: TRIGGER, isTest: false }
const TEST_RUN = { ...RUN, isTest: true }
const STEPS = [{ blockId: 'a', port: 'out', values: TRIGGER }]
const WAIT = { id: 'w', type: 'wait', title: 'Wait a bit', ref: 'wait', values: { time: 'ten_minutes' } }
const ASK = { blockId: 'q', userId: 9, text: 'Send it?', isEditable: false, interruptId: 'i1' }
const RUN_BROKE =
  'Soporti hit an error of its own while running the flow. Run it again, and if it fails the same way, tell an admin: the server logs say what broke.'
const RUN_GONE = 'The run was stopped, or its flow deleted, before this block.'
const CHECKPOINTER = { deleteThread: vi.fn() }

describe('flow runs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createFlowRun.mockResolvedValue(RUN)
    getFlowCheckpointer.mockResolvedValue(CHECKPOINTER)
    createExecutor.mockReturnValue('execute')
    claimAnsweredFlowRun.mockResolvedValue(null)
    listUntoldFlowAsks.mockResolvedValue([])
    waitFlowRun.mockResolvedValue(true)
    finishFlowRun.mockResolvedValue(true)
    isFlowRunLive.mockResolvedValue(true)
  })

  it('returns the running run, records how it ended and clears its saved state', async () => {
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })

    const { run, finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(run).toEqual(RUN)
    expect(createFlowRun).toHaveBeenCalledTimes(1)
    expect(createFlowRun).toHaveBeenCalledWith(3, {
      status: 'running',
      trigger: TRIGGER,
      graph: FLOW.graph,
      isTest: false,
    })
    expect(createExecutor).toHaveBeenCalledTimes(1)
    expect(createExecutor).toHaveBeenCalledWith({ userId: 7, trigger: TRIGGER, graph: FLOW.graph, isTest: false })
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, {
      execute: expect.any(Function),
      checkpointer: CHECKPOINTER,
      threadId: 'flow-run-11',
      answers: undefined,
      start: null,
    })
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'done', steps: STEPS, error: null })
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
    expect(notifyFlowEnded).not.toHaveBeenCalled()
  })

  it('records why the flow stopped', async () => {
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: { status: 'stopped', reason: 'No tries.' }, asks: [] })

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'stopped', steps: STEPS, error: 'No tries.' })
    expect(notifyFlowEnded).toHaveBeenCalledTimes(1)
    expect(notifyFlowEnded).toHaveBeenCalledWith(
      { ...FLOW, userId: 7 },
      { runId: 11, status: 'stopped', reason: 'No tries.' }
    )
  })

  it('runs no more blocks once the run is stopped or its flow deleted, and tells nobody about a run that is gone', async () => {
    const executor = vi.fn().mockResolvedValue({ values: {}, port: 'out' })
    createExecutor.mockReturnValue(executor)
    runFlowGraph.mockImplementation(async (_graph, { execute }) => {
      const ran = await execute(APPROVAL, { ticket: TRIGGER })
      isFlowRunLive.mockResolvedValue(false)
      const stopped = await execute(WAIT, { ticket: TRIGGER })

      return { steps: [ran, stopped], ending: { status: 'stopped', reason: stopped.stop }, asks: [] }
    })
    finishFlowRun.mockResolvedValue(false)

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(executor).toHaveBeenCalledTimes(1)
    expect(executor).toHaveBeenCalledWith(APPROVAL, { ticket: TRIGGER })
    expect(isFlowRunLive).toHaveBeenCalledTimes(2)
    expect(isFlowRunLive).toHaveBeenCalledWith(11)
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, {
      status: 'stopped',
      steps: [
        { values: {}, port: 'out' },
        { values: {}, stop: RUN_GONE },
      ],
      error: RUN_GONE,
    })
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
    expect(notifyFlowEnded).not.toHaveBeenCalled()
  })

  it('records a failure in plain words when the flow cannot run, and logs the error and when its state cannot be cleared', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    runFlowGraph.mockRejectedValue(new Error('Recursion limit reached'))
    CHECKPOINTER.deleteThread.mockRejectedValueOnce(new Error('DB down'))

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'failed', error: RUN_BROKE })
    expect(notifyFlowEnded).toHaveBeenCalledTimes(1)
    expect(notifyFlowEnded).toHaveBeenCalledWith(
      { ...FLOW, userId: 7 },
      { runId: 11, status: 'failed', reason: RUN_BROKE }
    )
    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3:', new Error('Recursion limit reached'))
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to clear the saved state of run 11:', 'DB down')

    consoleError.mockRestore()
  })

  it('keeps the steps a run took when it breaks after them, so its runs page shows how far it got', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [ASK] })
    createFlowAsks.mockRejectedValueOnce(new Error('DB down'))

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(waitFlowRun).not.toHaveBeenCalled()
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'failed', steps: STEPS, error: RUN_BROKE })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3:', new Error('DB down'))

    consoleError.mockRestore()
  })

  it('records a failed run as failed even when another way of it asks someone', async () => {
    const ending = { status: 'failed', blockId: 'a', reason: '"New tickets" failed: Zendesk is down' }
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending, asks: [ASK] })

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(createFlowAsks).not.toHaveBeenCalled()
    expect(waitFlowRun).not.toHaveBeenCalled()
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'failed', steps: STEPS, error: ending.reason })
    expect(closeFlowAsks).toHaveBeenCalledTimes(1)
    expect(closeFlowAsks).toHaveBeenCalledWith(11)
  })

  it('logs when the end of the run cannot be stored', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    runFlowGraph.mockRejectedValue(new Error('boom'))
    finishFlowRun.mockRejectedValue(new Error('DB down'))

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3:', new Error('boom'))
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to store run 11:', expect.any(Error))

    consoleError.mockRestore()
    finishFlowRun.mockReset()
  })

  it('starts a run at the block it is given, with what earlier blocks gave', async () => {
    const start = { blockIds: ['q'], steps: STEPS, outputs: { ticket: TRIGGER } }
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER, start })
    await finished

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, expect.objectContaining({ start, answers: undefined }))
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'done', steps: STEPS, error: null })
  })

  it('waits for who has to answer, tells them, and keeps the state', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-21T09:00:00Z'), toFake: ['Date'] })
    const created = { id: 21, ...ASK }
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [ASK] })
    listUntoldFlowAsks.mockResolvedValue([created])

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    await finished

    expect(createFlowAsks).toHaveBeenCalledTimes(1)
    expect(createFlowAsks).toHaveBeenCalledWith([
      {
        runId: 11,
        userId: 9,
        interruptId: 'i1',
        blockId: 'q',
        kind: 'approval',
        title: 'You say yes',
        text: 'Send it?',
        isEditable: false,
        expiresAt: new Date('2026-12-21T10:00:00Z'),
      },
    ])
    expect(waitFlowRun).toHaveBeenCalledTimes(1)
    expect(waitFlowRun).toHaveBeenCalledWith(11, { steps: STEPS })
    expect(listUntoldFlowAsks).toHaveBeenCalledTimes(1)
    expect(listUntoldFlowAsks).toHaveBeenCalledWith(11)
    expect(notifyFlowAsk).toHaveBeenCalledTimes(1)
    expect(notifyFlowAsk).toHaveBeenCalledWith({ ...FLOW, userId: 7 }, created)
    expect(markFlowAskTold).toHaveBeenCalledTimes(1)
    expect(markFlowAskTold).toHaveBeenCalledWith(21)
    expect(claimAnsweredFlowRun).toHaveBeenCalledTimes(1)
    expect(claimAnsweredFlowRun).toHaveBeenCalledWith(11)
    expect(finishFlowRun).not.toHaveBeenCalled()
    expect(CHECKPOINTER.deleteThread).not.toHaveBeenCalled()

    vi.useRealTimers()
  })

  it('tells whoever answers about a pause stored before a restart, even when the pause was already stored', async () => {
    const stored = { id: 21, ...ASK }
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [ASK] })
    listUntoldFlowAsks.mockResolvedValueOnce([stored]).mockResolvedValueOnce([])

    await (
      await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    ).finished
    await (
      await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    ).finished

    expect(createFlowAsks).toHaveBeenCalledTimes(2)
    expect(createFlowAsks).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({ runId: 11, interruptId: 'i1', blockId: 'q' }),
    ])
    expect(createFlowAsks).toHaveBeenLastCalledWith([
      expect.objectContaining({ runId: 11, interruptId: 'i1', blockId: 'q' }),
    ])
    expect(notifyFlowAsk).toHaveBeenCalledTimes(1)
    expect(notifyFlowAsk).toHaveBeenCalledWith({ ...FLOW, userId: 7 }, stored)
    expect(markFlowAskTold).toHaveBeenCalledTimes(1)
    expect(markFlowAskTold).toHaveBeenCalledWith(21)
  })

  it('goes on with the answers once someone answers, with the owner of the flow', async () => {
    claimAnsweredFlowRun.mockResolvedValue({ ...RUN, status: 'running' })
    findFlowToRun.mockResolvedValue({ ...FLOW, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: 'yes' } })
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })

    await continueFlowRun(11)

    expect(findFlowToRun).toHaveBeenCalledTimes(1)
    expect(findFlowToRun).toHaveBeenCalledWith(3)
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, expect.objectContaining({ answers: { i1: { port: 'yes' } } }))
    expect(markFlowAnswersUsed).toHaveBeenCalledTimes(1)
    expect(markFlowAnswersUsed).toHaveBeenCalledWith(11, ['i1'])
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'done', steps: STEPS, error: null })
  })

  it('leaves the answers unused when the run fails before it takes them', async () => {
    claimAnsweredFlowRun.mockResolvedValue({ ...RUN, status: 'running' })
    findFlowToRun.mockResolvedValue({ ...FLOW, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: 'yes' } })
    runFlowGraph.mockRejectedValue(new Error('Connection lost'))

    await continueFlowRun(11)

    expect(markFlowAnswersUsed).not.toHaveBeenCalled()
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'failed', error: RUN_BROKE })
  })

  it('puts a claimed run back to waiting when its answers cannot be read, so a later poll takes it again', async () => {
    claimAnsweredFlowRun.mockResolvedValue({ ...RUN, status: 'running' })
    findFlowToRun.mockResolvedValue({ ...FLOW, userId: 7 })
    readFlowAnswers.mockRejectedValue(new Error('Connection lost'))

    await expect(continueFlowRun(11)).rejects.toThrow('Connection lost')

    expect(releaseFlowRun).toHaveBeenCalledTimes(1)
    expect(releaseFlowRun).toHaveBeenCalledWith(11)
    expect(runFlowGraph).not.toHaveBeenCalled()
  })

  it('leaves a claimed run alone when its flow was deleted meanwhile', async () => {
    claimAnsweredFlowRun.mockResolvedValue({ ...RUN, status: 'running' })
    findFlowToRun.mockResolvedValue(null)

    await continueFlowRun(11)

    expect(readFlowAnswers).not.toHaveBeenCalled()
    expect(runFlowGraph).not.toHaveBeenCalled()
  })

  it('goes on with the graph the run started with, even when the flow changed since', async () => {
    const edited = { ...FLOW.graph, blocks: [{ id: 'a', ref: 'ticket' }] }
    claimAnsweredFlowRun.mockResolvedValue({ ...RUN, graph: FLOW.graph })
    findFlowToRun.mockResolvedValue({ ...FLOW, graph: edited, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: 'yes' } })
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })

    await continueFlowRun(11)

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, expect.objectContaining({ answers: { i1: { port: 'yes' } } }))
    expect(createExecutor).toHaveBeenCalledTimes(1)
    expect(createExecutor).toHaveBeenCalledWith({ userId: 7, trigger: TRIGGER, graph: FLOW.graph, isTest: false })
  })

  it('goes on only with the interrupted runs the caller lets through', async () => {
    listInterruptedFlowRuns.mockResolvedValue([RUN, { ...RUN, id: 12 }])
    findFlowToRun.mockResolvedValue({ ...FLOW, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns(run => run.id === 12)
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(resumed.map(({ run }) => run.id)).toEqual([12])
    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, expect.objectContaining({ threadId: 'flow-run-12' }))
  })

  it('goes on with the graph of the flow for a run stored without one', async () => {
    listInterruptedFlowRuns.mockResolvedValue([{ ...RUN, graph: null }])
    findFlowToRun.mockResolvedValue({ ...FLOW, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, expect.objectContaining({ threadId: 'flow-run-11' }))
  })

  it('leaves a run alone when there is no answer to go on with or another process took it', async () => {
    await continueFlowRun(11)

    expect(runFlowGraph).not.toHaveBeenCalled()
  })

  it('does not run again a run this process is already running, nor one whose flow is gone', async () => {
    let finishFirst
    runFlowGraph.mockImplementationOnce(() => new Promise(resolve => (finishFirst = resolve)))
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })
    findFlowToRun.mockResolvedValueOnce(null).mockResolvedValue({ ...FLOW, userId: 7 })
    listInterruptedFlowRuns.mockResolvedValue([RUN, { ...RUN, id: 12 }, { ...RUN, id: 13 }])

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER })
    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))
    finishFirst({ steps: STEPS, ending: null, asks: [] })
    await finished

    expect(runFlowGraph).toHaveBeenCalledTimes(2)
    expect(runFlowGraph.mock.calls.map(([, options]) => options.threadId)).toEqual(['flow-run-11', 'flow-run-13'])
  })

  it('goes on with the runs a restart interrupted', async () => {
    listInterruptedFlowRuns.mockResolvedValue([RUN])
    findFlowToRun.mockResolvedValue({ ...FLOW, userId: 7 })
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [] })

    const resumed = await resumeInterruptedFlowRuns()
    await Promise.all(resumed.map(({ finished }) => finished))

    expect(runFlowGraph).toHaveBeenCalledTimes(1)
    expect(runFlowGraph).toHaveBeenCalledWith(FLOW.graph, expect.objectContaining({ threadId: 'flow-run-11' }))
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'done', steps: STEPS, error: null })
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
    createFlowRun.mockResolvedValue(TEST_RUN)
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [ASK] })
    waitFlowRun.mockResolvedValue(false)

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER, isTest: true })
    await finished

    expect(waitFlowRun).toHaveBeenCalledTimes(1)
    expect(waitFlowRun).toHaveBeenCalledWith(11, { steps: STEPS })
    expect(closeFlowAsks).toHaveBeenCalledTimes(1)
    expect(closeFlowAsks).toHaveBeenCalledWith(11)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledTimes(1)
    expect(CHECKPOINTER.deleteThread).toHaveBeenCalledWith('flow-run-11')
    expect(claimAnsweredFlowRun).not.toHaveBeenCalled()
  })

  it('waits the time a Wait block says without telling anyone', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-21T09:00:00Z'), toFake: ['Date'] })
    const pause = { blockId: 'w', userId: 7, text: '', isEditable: false, interruptId: 'i2' }
    const flow = { ...FLOW, graph: { ...FLOW.graph, blocks: [...FLOW.graph.blocks, WAIT] } }
    runFlowGraph.mockResolvedValue({ steps: STEPS, ending: null, asks: [pause] })

    const { finished } = await startFlowRun(flow, { userId: 7, trigger: TRIGGER })
    await finished

    expect(createFlowAsks).toHaveBeenCalledTimes(1)
    expect(createFlowAsks).toHaveBeenCalledWith([
      expect.objectContaining({ kind: 'wait', title: 'Wait a bit', expiresAt: new Date('2026-12-21T09:10:00Z') }),
    ])
    expect(waitFlowRun).toHaveBeenCalledTimes(1)
    expect(waitFlowRun).toHaveBeenCalledWith(11, { steps: STEPS })
    expect(notifyFlowAsk).not.toHaveBeenCalled()

    vi.useRealTimers()
  })

  it('runs a test without telling anyone, and gives its asks an hour', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-21T09:00:00Z'), toFake: ['Date'] })
    createFlowRun.mockResolvedValue(TEST_RUN)
    runFlowGraph
      .mockResolvedValueOnce({ steps: STEPS, ending: null, asks: [ASK] })
      .mockResolvedValueOnce({ steps: STEPS, ending: { status: 'stopped', reason: 'No tries.' }, asks: [] })

    const { finished } = await startFlowRun(FLOW, { userId: 7, trigger: TRIGGER, isTest: true })
    await finished

    claimAnsweredFlowRun.mockResolvedValueOnce(TEST_RUN)
    findFlowToRun.mockResolvedValue({ ...FLOW, userId: 7 })
    readFlowAnswers.mockResolvedValue({ i1: { port: 'yes' } })

    await continueFlowRun(11)

    expect(createFlowRun).toHaveBeenCalledTimes(1)
    expect(createFlowRun).toHaveBeenCalledWith(3, {
      status: 'running',
      trigger: TRIGGER,
      graph: FLOW.graph,
      isTest: true,
    })
    expect(createExecutor).toHaveBeenCalledTimes(2)
    expect(createExecutor).toHaveBeenCalledWith({ userId: 7, trigger: TRIGGER, graph: FLOW.graph, isTest: true })
    expect(createFlowAsks).toHaveBeenCalledTimes(1)
    expect(createFlowAsks).toHaveBeenCalledWith([
      expect.objectContaining({ runId: 11, expiresAt: new Date('2026-12-21T10:00:00Z') }),
    ])
    expect(finishFlowRun).toHaveBeenCalledTimes(1)
    expect(finishFlowRun).toHaveBeenCalledWith(11, { status: 'stopped', steps: STEPS, error: 'No tries.' })
    expect(listUntoldFlowAsks).not.toHaveBeenCalled()
    expect(notifyFlowAsk).not.toHaveBeenCalled()
    expect(notifyFlowEnded).not.toHaveBeenCalled()

    vi.useRealTimers()
  })
})
