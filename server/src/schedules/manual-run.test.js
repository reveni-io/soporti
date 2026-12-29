import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./runner.js', () => ({ runSchedule: vi.fn() }))
vi.mock('../bots/routine-runner.js', () => ({ runBotRoutine: vi.fn() }))
vi.mock('../db/schedules.js', () => ({ markScheduleRun: vi.fn(), markScheduleStarted: vi.fn() }))

const { runSchedule } = await import('./runner.js')
const { runBotRoutine } = await import('../bots/routine-runner.js')
const { markScheduleRun, markScheduleStarted } = await import('../db/schedules.js')
const { isScheduleRunning } = await import('./run-tracker.js')
const { startManualRun } = await import('./manual-run.js')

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
    expect(runBotRoutine).toHaveBeenCalledWith(routine, CONVERSATION_STORE)
    expect(runSchedule).not.toHaveBeenCalled()
    expect(markScheduleRun).toHaveBeenCalledWith(9, { status: 'ok' })
  })

  it('records the failure of a routine run', async () => {
    runBotRoutine.mockRejectedValue(new Error('model down'))

    await startManualRun({ ...SCHEDULE, id: 9, botId: 4 }, CONVERSATION_STORE)

    expect(markScheduleRun).toHaveBeenCalledWith(9, { status: 'error', error: 'model down' })
  })
})
