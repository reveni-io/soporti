import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../db/schedules.js', () => ({
  claimDueSchedules: vi.fn(),
  finishScheduleRun: vi.fn(),
  requeueInterruptedSchedules: vi.fn(),
}))
vi.mock('./runner.js', () => ({ runSchedule: vi.fn() }))
vi.mock('../bots/routine-runner.js', () => ({ runBotRoutine: vi.fn() }))
vi.mock('../llm/model.js', () => ({ isConfigured: vi.fn() }))

const { claimDueSchedules, finishScheduleRun, requeueInterruptedSchedules } = await import('../db/schedules.js')
const { runSchedule } = await import('./runner.js')
const { runBotRoutine } = await import('../bots/routine-runner.js')
const { isConfigured } = await import('../llm/model.js')
const { isScheduleRunning } = await import('./run-tracker.js')
const { recoverInterruptedScheduleRuns, runPollOnce, startSchedulePoller, stopSchedulePoller } =
  await import('./poller.js')

const STORE = { createScheduled: vi.fn() }

const DAILY = { id: 1, question: 'Failed payments', frequency: 'daily', minute: 0, hour: 9, timezone: 'Europe/Madrid' }
const HOURLY = { id: 2, question: 'Open PRs', frequency: 'hourly', minute: 30, timezone: 'Europe/Madrid' }
const ROUTINE = {
  id: 3,
  botId: 4,
  title: 'Ticket triage',
  question: 'Triage the new tickets',
  frequency: 'weekdays',
  minute: 0,
  hour: 17,
  timezone: 'Europe/Madrid',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  isConfigured.mockResolvedValue(true)
  claimDueSchedules.mockResolvedValue([])
  finishScheduleRun.mockResolvedValue(undefined)
  runSchedule.mockResolvedValue({ conversationId: 'conv_1' })
  runBotRoutine.mockResolvedValue({ posted: true })
})

afterEach(() => {
  stopSchedulePoller()
  vi.restoreAllMocks()
})

describe('runPollOnce', () => {
  it('does nothing while the LLM provider is not configured', async () => {
    isConfigured.mockResolvedValue(false)

    expect(await runPollOnce(STORE)).toEqual({ ran: 0 })
    expect(claimDueSchedules).not.toHaveBeenCalled()
  })

  it('runs every due schedule and marks it as successful', async () => {
    claimDueSchedules.mockResolvedValue([DAILY, HOURLY])

    expect(await runPollOnce(STORE)).toEqual({ ran: 2 })

    expect(runSchedule).toHaveBeenNthCalledWith(1, DAILY, STORE)
    expect(runSchedule).toHaveBeenNthCalledWith(2, HOURLY, STORE)
    expect(finishScheduleRun).toHaveBeenNthCalledWith(1, DAILY, { status: 'ok' })
    expect(finishScheduleRun).toHaveBeenNthCalledWith(2, HOURLY, { status: 'ok' })
  })

  it('reports a schedule as running while the poller answers it', async () => {
    const runningDuringTheRun = []
    claimDueSchedules.mockResolvedValue([DAILY])
    runSchedule.mockImplementation(async () => {
      runningDuringTheRun.push(isScheduleRunning(DAILY.id))
      return { conversationId: 'conv_1' }
    })

    await runPollOnce(STORE)

    expect(runningDuringTheRun).toEqual([true])
    expect(isScheduleRunning(DAILY.id)).toBe(false)
  })

  it('hands the routine of a bot to the bot runner and the rest to the schedule runner', async () => {
    claimDueSchedules.mockResolvedValue([DAILY, ROUTINE])

    expect(await runPollOnce(STORE)).toEqual({ ran: 2 })

    expect(runSchedule).toHaveBeenCalledTimes(1)
    expect(runSchedule).toHaveBeenCalledWith(DAILY, STORE)
    expect(runBotRoutine).toHaveBeenCalledTimes(1)
    expect(runBotRoutine).toHaveBeenCalledWith(ROUTINE, STORE)
    expect(finishScheduleRun).toHaveBeenNthCalledWith(2, ROUTINE, { status: 'ok' })
  })

  it('counts a routine that had nothing to report as a successful run', async () => {
    claimDueSchedules.mockResolvedValue([ROUTINE])
    runBotRoutine.mockResolvedValue({ posted: false })

    expect(await runPollOnce(STORE)).toEqual({ ran: 1 })

    expect(finishScheduleRun).toHaveBeenCalledWith(ROUTINE, { status: 'ok' })
  })

  it('records the failure of a routine run', async () => {
    claimDueSchedules.mockResolvedValue([ROUTINE])
    runBotRoutine.mockRejectedValue(new Error('model unavailable'))

    expect(await runPollOnce(STORE)).toEqual({ ran: 0 })

    expect(finishScheduleRun).toHaveBeenCalledWith(ROUTINE, { status: 'error', error: 'model unavailable' })
  })

  it('claims a bounded batch and advances the next run of each row', async () => {
    await runPollOnce(STORE)

    const [limit, nextRunFor] = claimDueSchedules.mock.calls[0]
    expect(limit).toBeGreaterThan(0)
    expect(nextRunFor(DAILY)).toBeInstanceOf(Date)
  })

  it('records the failure and keeps running the rest of the batch', async () => {
    claimDueSchedules.mockResolvedValue([DAILY, HOURLY])
    runSchedule.mockRejectedValueOnce(new Error('model unavailable'))

    expect(await runPollOnce(STORE)).toEqual({ ran: 1 })

    expect(finishScheduleRun).toHaveBeenNthCalledWith(1, DAILY, { status: 'error', error: 'model unavailable' })
    expect(finishScheduleRun).toHaveBeenNthCalledWith(2, HOURLY, { status: 'ok' })
  })

  it('truncates a long failure message before storing it', async () => {
    claimDueSchedules.mockResolvedValue([DAILY])
    runSchedule.mockRejectedValue(new Error('x'.repeat(900)))

    await runPollOnce(STORE)

    const [, { error }] = finishScheduleRun.mock.calls[0]
    expect(error).toHaveLength(500)
  })

  it('survives a failure while storing the run status', async () => {
    claimDueSchedules.mockResolvedValue([DAILY])
    runSchedule.mockRejectedValue(new Error('model unavailable'))
    finishScheduleRun.mockRejectedValue(new Error('db down'))

    expect(await runPollOnce(STORE)).toEqual({ ran: 0 })
  })
})

describe('startSchedulePoller', () => {
  it('polls immediately and then on every interval', async () => {
    vi.useFakeTimers()
    claimDueSchedules.mockResolvedValue([DAILY])

    startSchedulePoller(STORE)
    await vi.advanceTimersByTimeAsync(0)
    expect(claimDueSchedules).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(claimDueSchedules).toHaveBeenCalledTimes(2)

    vi.useRealTimers()
  })

  it('keeps a single interval when called twice', () => {
    const first = startSchedulePoller(STORE)
    const second = startSchedulePoller(STORE)

    expect(second).toBe(first)
  })

  it('stops polling after stopSchedulePoller', async () => {
    vi.useFakeTimers()

    startSchedulePoller(STORE)
    await vi.advanceTimersByTimeAsync(0)
    stopSchedulePoller()
    await vi.advanceTimersByTimeAsync(180_000)

    expect(claimDueSchedules).toHaveBeenCalledTimes(1)

    vi.useRealTimers()
  })
})

describe('stopping while a batch runs', () => {
  it('does not start the claimed schedules that come after the stop', async () => {
    claimDueSchedules.mockResolvedValue([DAILY, HOURLY])
    runSchedule.mockImplementationOnce(async () => {
      stopSchedulePoller()
      return { conversationId: 'conv_1' }
    })
    startSchedulePoller(STORE)
    await vi.waitFor(() => expect(runSchedule).toHaveBeenCalledTimes(1))

    expect(await runPollOnce(STORE)).toEqual({ ran: 0 })
    expect(runSchedule).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(finishScheduleRun).toHaveBeenCalledTimes(1))
    expect(finishScheduleRun).toHaveBeenCalledWith(DAILY, { status: 'ok' })
  })
})

describe('recoverInterruptedScheduleRuns', () => {
  it('puts the interrupted runs back and says how many it gave up on', async () => {
    requeueInterruptedSchedules.mockResolvedValue({ requeued: 2, abandoned: 1 })

    await recoverInterruptedScheduleRuns()

    expect(requeueInterruptedSchedules).toHaveBeenCalledTimes(1)
    expect(requeueInterruptedSchedules).toHaveBeenCalledWith(expect.stringContaining('interrupted this run twice'))
    const logged = console.log.mock.calls.map(call => call.join(' '))
    expect(logged.some(line => line.includes('Re-queued 2 routine run(s)'))).toBe(true)
    expect(logged.some(line => line.includes('Gave up on 1 routine run(s)'))).toBe(true)
  })

  it('stays quiet when nothing was interrupted', async () => {
    requeueInterruptedSchedules.mockResolvedValue({ requeued: 0, abandoned: 0 })

    await recoverInterruptedScheduleRuns()

    expect(console.log).not.toHaveBeenCalled()
  })
})
