import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../db/schedules.js', () => ({
  claimDueSchedules: vi.fn(),
  markScheduleRun: vi.fn(),
  markScheduleStarted: vi.fn(),
}))
vi.mock('./runner.js', () => ({ runSchedule: vi.fn() }))
vi.mock('../bots/routine-runner.js', () => ({ runBotRoutine: vi.fn() }))
vi.mock('../llm/model.js', () => ({ isConfigured: vi.fn() }))

const { claimDueSchedules, markScheduleRun, markScheduleStarted } = await import('../db/schedules.js')
const { runSchedule } = await import('./runner.js')
const { runBotRoutine } = await import('../bots/routine-runner.js')
const { launchRoutine } = await import('./manual-run.js')
const { isConfigured } = await import('../llm/model.js')
const { isScheduleRunning, trackScheduleRun } = await import('./run-tracker.js')
const { runPollOnce, startSchedulePoller, stopSchedulePoller } = await import('./poller.js')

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
  markScheduleRun.mockResolvedValue(undefined)
  markScheduleStarted.mockResolvedValue(undefined)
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
    expect(markScheduleRun).toHaveBeenNthCalledWith(1, 1, { status: 'ok' })
    expect(markScheduleRun).toHaveBeenNthCalledWith(2, 2, { status: 'ok' })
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

  it.each([
    ['scheduled query', DAILY],
    ['routine', ROUTINE],
  ])('skips a claimed %s that is still running, without counting it as a start', async (_kind, running) => {
    let releaseEarlierRun
    const earlierRun = trackScheduleRun(running.id, () => new Promise(resolve => (releaseEarlierRun = resolve)))
    claimDueSchedules.mockResolvedValue([running, HOURLY])

    expect(await runPollOnce(STORE)).toEqual({ ran: 1 })
    expect(runBotRoutine).not.toHaveBeenCalled()
    expect(markScheduleStarted).toHaveBeenCalledTimes(1)
    expect(markScheduleStarted).toHaveBeenCalledWith(HOURLY.id)
    expect(runSchedule).toHaveBeenCalledTimes(1)
    expect(runSchedule).toHaveBeenCalledWith(HOURLY, STORE)
    expect(markScheduleRun).toHaveBeenCalledTimes(1)
    expect(markScheduleRun).toHaveBeenCalledWith(HOURLY.id, { status: 'ok' })

    releaseEarlierRun()
    await earlierRun
  })

  it('counts as running from the moment it is picked, before its start is stored', async () => {
    let storeStart
    markScheduleStarted.mockReturnValue(new Promise(resolve => (storeStart = resolve)))
    claimDueSchedules.mockResolvedValue([DAILY])

    const poll = runPollOnce(STORE)
    await vi.waitFor(() => expect(markScheduleStarted).toHaveBeenCalledWith(DAILY.id))

    expect(isScheduleRunning(DAILY.id)).toBe(true)
    expect(runSchedule).not.toHaveBeenCalled()

    storeStart()
    expect(await poll).toEqual({ ran: 1 })
    expect(runSchedule).toHaveBeenCalledTimes(1)
  })

  it('runs the claimed schedules side by side instead of one after another', async () => {
    let releaseFirst
    runSchedule.mockImplementationOnce(() => new Promise(resolve => (releaseFirst = resolve)))
    claimDueSchedules.mockResolvedValue([DAILY, HOURLY])

    const poll = runPollOnce(STORE)
    await vi.waitFor(() => expect(runSchedule).toHaveBeenCalledTimes(2))
    releaseFirst({ conversationId: 'conv_1' })

    expect(await poll).toEqual({ ran: 2 })
  })

  it('hands the routine of a bot to the bot runner and the rest to the schedule runner', async () => {
    claimDueSchedules.mockResolvedValue([DAILY, ROUTINE])

    expect(await runPollOnce(STORE)).toEqual({ ran: 2 })

    expect(runSchedule).toHaveBeenCalledTimes(1)
    expect(runSchedule).toHaveBeenCalledWith(DAILY, STORE)
    expect(runBotRoutine).toHaveBeenCalledTimes(1)
    expect(runBotRoutine).toHaveBeenCalledWith(ROUTINE, STORE, { launchRoutine })
    expect(markScheduleRun).toHaveBeenNthCalledWith(2, 3, { status: 'ok' })
  })

  it('counts a routine that had nothing to report as a successful run', async () => {
    claimDueSchedules.mockResolvedValue([ROUTINE])
    runBotRoutine.mockResolvedValue({ posted: false })

    expect(await runPollOnce(STORE)).toEqual({ ran: 1 })

    expect(markScheduleRun).toHaveBeenCalledWith(3, { status: 'ok' })
  })

  it('counts a scheduled query whose input had nothing new as a successful run', async () => {
    claimDueSchedules.mockResolvedValue([DAILY])
    runSchedule.mockResolvedValue({ conversationId: null })

    expect(await runPollOnce(STORE)).toEqual({ ran: 1 })

    expect(markScheduleRun).toHaveBeenCalledWith(1, { status: 'ok' })
    expect(console.log).toHaveBeenCalledWith(expect.any(String), 'Schedule 1 found nothing new in its input')
  })

  it('records the failure of a routine run', async () => {
    claimDueSchedules.mockResolvedValue([ROUTINE])
    runBotRoutine.mockRejectedValue(new Error('model unavailable'))

    expect(await runPollOnce(STORE)).toEqual({ ran: 0 })

    expect(markScheduleRun).toHaveBeenCalledWith(3, { status: 'error', error: 'model unavailable' })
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

    expect(markScheduleRun).toHaveBeenNthCalledWith(1, 1, { status: 'error', error: 'model unavailable' })
    expect(markScheduleRun).toHaveBeenNthCalledWith(2, 2, { status: 'ok' })
  })

  it('truncates a long failure message before storing it', async () => {
    claimDueSchedules.mockResolvedValue([DAILY])
    runSchedule.mockRejectedValue(new Error('x'.repeat(900)))

    await runPollOnce(STORE)

    const [, { error }] = markScheduleRun.mock.calls[0]
    expect(error).toHaveLength(500)
  })

  it('survives a failure while storing the run status', async () => {
    claimDueSchedules.mockResolvedValue([DAILY])
    runSchedule.mockRejectedValue(new Error('model unavailable'))
    markScheduleRun.mockRejectedValue(new Error('db down'))

    expect(await runPollOnce(STORE)).toEqual({ ran: 0 })
    expect(runSchedule).toHaveBeenCalledTimes(1)
    expect(runSchedule).toHaveBeenCalledWith(DAILY, STORE)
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
