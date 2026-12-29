import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/routines.js', () => ({ listRoutines: vi.fn() }))

const { listRoutines } = await import('../db/routines.js')
const { trackScheduleRun } = await import('../schedules/run-tracker.js')
const { bindRoutineLaunches } = await import('./routine-launches.js')

const STORE = { name: 'store' }
const TRIAGER = { id: 4, name: 'Ticket triager' }
const DISPUTES = {
  id: 31,
  title: 'Disputes sweep',
  instruction: 'Answer the new disputes.',
  frequency: 'daily',
  minute: 0,
  hour: 9,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
  paused: true,
}
const REFUNDS = { ...DISPUTES, id: 32, title: 'Refund retries', frequency: 'hourly', minute: 15, paused: false }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('bindRoutineLaunches', () => {
  it('lists the routines of a bot of the user without their instruction, saying which one is running', async () => {
    listRoutines.mockResolvedValue([DISPUTES, REFUNDS])
    const routines = bindRoutineLaunches(vi.fn(), { conversationStore: STORE, userId: 7, from: TRIAGER })
    let release
    const running = trackScheduleRun(32, () => new Promise(resolve => (release = resolve)))

    const listed = await routines.list(5)
    release()
    await running

    expect(listRoutines).toHaveBeenCalledTimes(1)
    expect(listRoutines).toHaveBeenCalledWith({ botId: 5, userId: 7 })
    expect(listed).toEqual([
      { id: 31, title: 'Disputes sweep', schedule: 'every day at 09:00 (Europe/Madrid)', paused: true, running: false },
      { id: 32, title: 'Refund retries', schedule: 'every hour at :15 (Europe/Madrid)', paused: false, running: true },
    ])
  })

  it('launches a routine of a bot of the user on behalf of the bot that asked', async () => {
    const launchRoutine = vi.fn().mockResolvedValue({ routine: DISPUTES, refusal: null })
    const routines = bindRoutineLaunches(launchRoutine, { conversationStore: STORE, userId: 7, from: TRIAGER })

    const launched = await routines.launch({ botId: 5, routineId: 31 })

    expect(launched).toEqual({ routine: DISPUTES, refusal: null })
    expect(launchRoutine).toHaveBeenCalledTimes(1)
    expect(launchRoutine).toHaveBeenCalledWith(
      31,
      { botId: 5, userId: 7 },
      { conversationStore: STORE, launchedBy: 'Ticket triager' }
    )
  })

  it('launches on behalf of Soporti from the chat that is not a bot', async () => {
    const launchRoutine = vi.fn().mockResolvedValue({ routine: DISPUTES, refusal: null })
    const routines = bindRoutineLaunches(launchRoutine, { conversationStore: STORE, userId: 7, from: null })

    await routines.launch({ botId: 5, routineId: 31 })

    expect(launchRoutine).toHaveBeenCalledTimes(1)
    expect(launchRoutine).toHaveBeenCalledWith(
      31,
      { botId: 5, userId: 7 },
      { conversationStore: STORE, launchedBy: 'Soporti' }
    )
  })
})
