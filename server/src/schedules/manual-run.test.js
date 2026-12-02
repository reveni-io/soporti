import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./runner.js', () => ({ runSchedule: vi.fn() }))
vi.mock('../db/schedules.js', () => ({ markManualScheduleRun: vi.fn() }))

const { runSchedule } = await import('./runner.js')
const { markManualScheduleRun } = await import('../db/schedules.js')
const { isScheduleRunning } = await import('./run-tracker.js')
const { startManualRun } = await import('./manual-run.js')

const SCHEDULE = { id: 8, userId: 1, question: 'Failed payments' }
const CONVERSATION_STORE = { name: 'store' }

describe('startManualRun', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    markManualScheduleRun.mockResolvedValue()
  })

  it('runs the schedule, records the success and stops reporting it as running', async () => {
    runSchedule.mockResolvedValue({ conversationId: 'c1' })

    const run = startManualRun(SCHEDULE, CONVERSATION_STORE)

    expect(isScheduleRunning(8)).toBe(true)
    await run
    expect(isScheduleRunning(8)).toBe(false)
    expect(runSchedule).toHaveBeenCalledTimes(1)
    expect(runSchedule).toHaveBeenCalledWith(SCHEDULE, CONVERSATION_STORE)
    expect(markManualScheduleRun).toHaveBeenCalledTimes(1)
    expect(markManualScheduleRun).toHaveBeenCalledWith(8, { status: 'ok' })
  })

  it('records a failed run with its error cut to the stored length', async () => {
    runSchedule.mockRejectedValue(new Error('x'.repeat(600)))

    await startManualRun(SCHEDULE, CONVERSATION_STORE)

    expect(markManualScheduleRun).toHaveBeenCalledTimes(1)
    expect(markManualScheduleRun).toHaveBeenCalledWith(8, { status: 'error', error: 'x'.repeat(500) })
    expect(isScheduleRunning(8)).toBe(false)
  })

  it('settles even when the failure cannot be recorded', async () => {
    runSchedule.mockRejectedValue(new Error('boom'))
    markManualScheduleRun.mockRejectedValue(new Error('db down'))

    await expect(startManualRun(SCHEDULE, CONVERSATION_STORE)).resolves.toBeUndefined()
    expect(isScheduleRunning(8)).toBe(false)
  })
})
