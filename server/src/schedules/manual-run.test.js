import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./runner.js', () => ({ runSchedule: vi.fn() }))
vi.mock('../bots/routine-runner.js', () => ({ runBotRoutine: vi.fn() }))
vi.mock('../db/schedules.js', () => ({ markScheduleRun: vi.fn(), markScheduleStarted: vi.fn() }))
vi.mock('../db/routines.js', () => ({ getRunnableRoutine: vi.fn() }))
vi.mock('../llm/model.js', () => ({ isChannelConfigured: vi.fn() }))

const { runSchedule } = await import('./runner.js')
const { runBotRoutine } = await import('../bots/routine-runner.js')
const { markScheduleRun, markScheduleStarted } = await import('../db/schedules.js')
const { getRunnableRoutine } = await import('../db/routines.js')
const { isChannelConfigured } = await import('../llm/model.js')
const { isScheduleRunning, trackScheduleRun } = await import('./run-tracker.js')
const { launchRoutine, startManualRun } = await import('./manual-run.js')

const SCHEDULE = { id: 8, userId: 1, question: 'Failed payments' }
const CONVERSATION_STORE = { name: 'store' }

describe('startManualRun', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    markScheduleRun.mockResolvedValue()
    markScheduleStarted.mockResolvedValue()
  })

  it('runs the schedule, records the success and stops reporting it as running', async () => {
    runSchedule.mockResolvedValue({ conversationId: 'c1' })

    const run = startManualRun(SCHEDULE, CONVERSATION_STORE)

    expect(isScheduleRunning(8)).toBe(true)
    await run
    expect(isScheduleRunning(8)).toBe(false)
    expect(runSchedule).toHaveBeenCalledTimes(1)
    expect(runSchedule).toHaveBeenCalledWith(SCHEDULE, CONVERSATION_STORE)
    expect(markScheduleRun).toHaveBeenCalledTimes(1)
    expect(markScheduleRun).toHaveBeenCalledWith(8, { status: 'ok' })
  })

  it('stores when the run started before running it, so the next run looks back that far', async () => {
    const order = []
    markScheduleStarted.mockImplementation(async id => order.push(`started ${id}`))
    runSchedule.mockImplementation(async () => order.push('ran'))

    await startManualRun(SCHEDULE, CONVERSATION_STORE)

    expect(order).toEqual(['started 8', 'ran'])
  })

  it('settles and records the failure when the start cannot be stored', async () => {
    markScheduleStarted.mockRejectedValue(new Error('db down'))

    await expect(startManualRun(SCHEDULE, CONVERSATION_STORE)).resolves.toBeUndefined()
    expect(markScheduleRun).toHaveBeenCalledTimes(1)
    expect(markScheduleRun).toHaveBeenCalledWith(8, { status: 'error', error: 'db down' })
    expect(isScheduleRunning(8)).toBe(false)
  })

  it('records a failed run with its error cut to the stored length', async () => {
    runSchedule.mockRejectedValue(new Error('x'.repeat(600)))

    await startManualRun(SCHEDULE, CONVERSATION_STORE)

    expect(markScheduleRun).toHaveBeenCalledTimes(1)
    expect(markScheduleRun).toHaveBeenCalledWith(8, { status: 'error', error: 'x'.repeat(500) })
    expect(isScheduleRunning(8)).toBe(false)
  })

  it('settles even when the failure cannot be recorded', async () => {
    runSchedule.mockRejectedValue(new Error('boom'))
    markScheduleRun.mockRejectedValue(new Error('db down'))

    await expect(startManualRun(SCHEDULE, CONVERSATION_STORE)).resolves.toBeUndefined()
    expect(isScheduleRunning(8)).toBe(false)
  })

  it('runs a routine of a bot with the routine runner and not the schedule runner', async () => {
    const routine = { ...SCHEDULE, id: 9, botId: 4 }
    runBotRoutine.mockResolvedValue({ posted: true })

    await startManualRun(routine, CONVERSATION_STORE)

    expect(runBotRoutine).toHaveBeenCalledTimes(1)
    expect(runBotRoutine).toHaveBeenCalledWith(routine, CONVERSATION_STORE, { launchedBy: null, launchRoutine })
    expect(runSchedule).not.toHaveBeenCalled()
    expect(markScheduleRun).toHaveBeenCalledWith(9, { status: 'ok' })
  })

  it('records the failure of a routine run', async () => {
    runBotRoutine.mockRejectedValue(new Error('model down'))

    await startManualRun({ ...SCHEDULE, id: 9, botId: 4 }, CONVERSATION_STORE)

    expect(markScheduleRun).toHaveBeenCalledWith(9, { status: 'error', error: 'model down' })
  })
})

describe('launchRoutine', () => {
  const ROUTINE = {
    id: 9,
    userId: 7,
    botId: 4,
    title: 'Disputes sweep',
    question: 'Answer the disputes.',
    paused: true,
  }
  const SCOPE = { botId: 4, userId: 7 }

  beforeEach(() => {
    vi.clearAllMocks()
    getRunnableRoutine.mockResolvedValue(ROUTINE)
    isChannelConfigured.mockResolvedValue(true)
    markScheduleRun.mockResolvedValue()
    markScheduleStarted.mockResolvedValue()
  })

  it('starts a paused routine as it is, on behalf of who launched it, without waiting for the run', async () => {
    let finishRun
    runBotRoutine.mockReturnValue(new Promise(resolve => (finishRun = resolve)))

    const launched = await launchRoutine(9, SCOPE, { conversationStore: CONVERSATION_STORE, launchedBy: 'Legal' })

    expect(launched).toEqual({ routine: ROUTINE, refusal: null })
    expect(isScheduleRunning(9)).toBe(true)
    expect(getRunnableRoutine).toHaveBeenCalledWith(9, SCOPE)
    expect(isChannelConfigured).toHaveBeenCalledWith('bots')
    expect(runBotRoutine).toHaveBeenCalledTimes(1)
    expect(runBotRoutine).toHaveBeenCalledWith(ROUTINE, CONVERSATION_STORE, { launchedBy: 'Legal', launchRoutine })

    finishRun({ posted: true })
    await vi.waitFor(() => expect(isScheduleRunning(9)).toBe(false))
    expect(markScheduleRun).toHaveBeenCalledWith(9, { status: 'ok' })
  })

  it('refuses a routine that is missing or belongs to another user or bot', async () => {
    getRunnableRoutine.mockResolvedValue(null)

    const launched = await launchRoutine(9, { botId: 4, userId: 8 }, { conversationStore: CONVERSATION_STORE })

    expect(launched).toEqual({ routine: null, refusal: 'not_found' })
    expect(getRunnableRoutine).toHaveBeenCalledWith(9, { botId: 4, userId: 8 })
    expect(runBotRoutine).not.toHaveBeenCalled()
  })

  it('refuses a routine that is already running and leaves that run alone', async () => {
    let release
    const running = trackScheduleRun(9, () => new Promise(resolve => (release = resolve)))

    const launched = await launchRoutine(9, SCOPE, { conversationStore: CONVERSATION_STORE })
    release()
    await running

    expect(launched).toEqual({ routine: ROUTINE, refusal: 'running' })
    expect(runBotRoutine).not.toHaveBeenCalled()
  })

  it('starts one run when the same routine is launched twice at once', async () => {
    let finishRun
    runBotRoutine.mockReturnValue(new Promise(resolve => (finishRun = resolve)))

    const launches = await Promise.all([
      launchRoutine(9, SCOPE, { conversationStore: CONVERSATION_STORE }),
      launchRoutine(9, SCOPE, { conversationStore: CONVERSATION_STORE }),
    ])
    finishRun({ posted: false })

    expect(launches.map(launched => launched.refusal)).toEqual([null, 'running'])
    expect(runBotRoutine).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(isScheduleRunning(9)).toBe(false))
  })

  it('refuses every routine while the model of the bots is not configured', async () => {
    isChannelConfigured.mockResolvedValue(false)

    const launched = await launchRoutine(9, SCOPE, { conversationStore: CONVERSATION_STORE })

    expect(launched).toEqual({ routine: ROUTINE, refusal: 'not_configured' })
    expect(runBotRoutine).not.toHaveBeenCalled()
  })
})
