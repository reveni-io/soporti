import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  FLOW_AGENT_BLOCK,
  FLOW_BOT_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_TICKET_MODE,
  FLOW_ZENDESK_TICKETS_BLOCK,
  LLM_CHANNEL_BOTS,
} from '../constants.js'

vi.mock('../db/flow-items.js', () => ({ claimFlowItem: vi.fn(), isFlowItemClaimed: vi.fn() }))
vi.mock('../db/flow-asks.js', () => ({ answerLateFlowAsks: vi.fn() }))
vi.mock('../db/flow-runs.js', () => ({ listAnsweredFlowRuns: vi.fn() }))
vi.mock('../db/flows.js', () => {
  return {
    findEnabledFlow: vi.fn(),
    listEnabledFlows: vi.fn(),
    setFlowCheckedAt: vi.fn(),
    turnFlowOff: vi.fn(),
  }
})
vi.mock('../llm/model.js', () => ({ isChannelConfigured: vi.fn() }))
vi.mock('./run.js', () => ({ continueFlowRun: vi.fn(), resumeInterruptedFlowRuns: vi.fn(), startFlowRun: vi.fn() }))
vi.mock('./notify.js', () => {
  return {
    notifyFlowCannotCheck: vi.fn(),
    notifyFlowMissed: vi.fn(),
    notifyFlowTurnedOff: vi.fn(),
  }
})
vi.mock('./triggers.js', () => ({ findTriggerSource: vi.fn() }))

const { claimFlowItem, isFlowItemClaimed } = await import('../db/flow-items.js')
const { answerLateFlowAsks } = await import('../db/flow-asks.js')
const { listAnsweredFlowRuns } = await import('../db/flow-runs.js')
const { findEnabledFlow, listEnabledFlows, setFlowCheckedAt, turnFlowOff } = await import('../db/flows.js')
const { isChannelConfigured } = await import('../llm/model.js')
const { continueFlowRun, resumeInterruptedFlowRuns, startFlowRun } = await import('./run.js')
const { notifyFlowCannotCheck, notifyFlowMissed, notifyFlowTurnedOff } = await import('./notify.js')
const { findTriggerSource } = await import('./triggers.js')
const {
  _resetFlowPollerForTests,
  continueAnsweredRun,
  hasRoomForRun,
  runFlowPollOnce,
  startFlowPoller,
  stopFlowPoller,
  trackRun,
} = await import('./poller.js')

const CHECKED_AT = new Date('2026-12-21T09:00:00Z')
const SLOW_RESUME_MS = 5
const CANNOT_CHECK =
  'Soporti failed to check it 3 times in a row, so no run started meanwhile. It keeps trying and catches up once a check works. The last error was: '
const FLOW = {
  id: 3,
  userId: 7,
  graph: {
    blocks: [
      {
        id: 'a',
        type: FLOW_ZENDESK_TICKETS_BLOCK,
        values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
      },
      { id: 'b', type: FLOW_AGENT_BLOCK },
    ],
    lines: [],
  },
  triggerCheckedAt: CHECKED_AT,
  watchedSince: new Date('2026-12-20T18:00:00Z'),
}
const findItems = vi.fn()
const readItem = vi.fn()

describe('runFlowPollOnce', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    _resetFlowPollerForTests()
    isChannelConfigured.mockResolvedValue(true)
    listEnabledFlows.mockResolvedValue([FLOW])
    findEnabledFlow.mockImplementation(async id => {
      const listed = await listEnabledFlows.mock.results.at(-1).value

      return listed.find(flow => flow.id === id) ?? null
    })
    findItems.mockResolvedValue({
      items: [
        { key: 'ticket:48213', ref: '48213' },
        { key: 'ticket:48217', ref: '48217' },
      ],
      checkedUntil: null,
    })
    isFlowItemClaimed.mockResolvedValue(false)
    claimFlowItem.mockResolvedValue(true)
    readItem.mockImplementation(async (_userId, item) => ({ id: item.ref }))
    findTriggerSource.mockReturnValue({ findItems, readItem })
    startFlowRun.mockResolvedValue({ run: { id: 11 }, finished: Promise.resolve() })
    listAnsweredFlowRuns.mockResolvedValue([])
    continueFlowRun.mockResolvedValue()
    resumeInterruptedFlowRuns.mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('answers the questions past their time, then goes on with every answered run nobody went on with', async () => {
    const order = []

    answerLateFlowAsks.mockImplementation(async () => order.push('late'))
    listAnsweredFlowRuns.mockImplementation(async () => {
      order.push('list')
      return [
        { id: 11, flowId: 3 },
        { id: 12, flowId: 4 },
      ]
    })

    await runFlowPollOnce()

    expect(order).toEqual(['late', 'list'])
    expect(answerLateFlowAsks).toHaveBeenCalledTimes(1)
    expect(answerLateFlowAsks).toHaveBeenCalledWith(expect.any(Date))
    expect(continueFlowRun).toHaveBeenCalledTimes(2)
    expect(continueFlowRun.mock.calls).toEqual([[11], [12]])
  })

  it('runs the flow once on each new ticket and then moves on what it has checked', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }

    await runFlowPollOnce()

    expect(findItems).toHaveBeenCalledTimes(1)
    expect(findItems).toHaveBeenCalledWith(7, start, CHECKED_AT, { watchedSince: FLOW.watchedSince })
    expect(startFlowRun).toHaveBeenCalledTimes(2)
    expect(startFlowRun).toHaveBeenNthCalledWith(1, FLOW, {
      userId: 7,
      trigger: { id: '48213' },
      itemKey: 'ticket:48213',
    })
    expect(startFlowRun).toHaveBeenNthCalledWith(2, FLOW, {
      userId: 7,
      trigger: { id: '48217' },
      itemKey: 'ticket:48217',
    })
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(3, expect.any(Date), CHECKED_AT)
    expect(setFlowCheckedAt.mock.calls[0][1].getTime()).toBeGreaterThan(CHECKED_AT.getTime())
  })

  it('skips a ticket the flow already ran on', async () => {
    const ticket = { key: 'ticket:48217', ref: '48217' }

    isFlowItemClaimed.mockResolvedValueOnce(true)

    await runFlowPollOnce()

    expect(readItem).toHaveBeenCalledTimes(1)
    expect(readItem).toHaveBeenCalledWith(7, ticket)
    expect(startFlowRun).toHaveBeenCalledTimes(1)
    expect(startFlowRun).toHaveBeenCalledWith(FLOW, { userId: 7, trigger: { id: '48217' }, itemKey: 'ticket:48217' })
  })

  it('goes on with the next ticket when one cannot be read, leaves it unclaimed and checks again from the same time', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    readItem.mockRejectedValueOnce(new Error('Zendesk is down'))

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(1)
    expect(startFlowRun).toHaveBeenCalledWith(FLOW, { userId: 7, trigger: { id: '48217' }, itemKey: 'ticket:48217' })
    expect(claimFlowItem).not.toHaveBeenCalled()
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(3, CHECKED_AT, CHECKED_AT)
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to run flow 3 on ticket:48213:', 'Zendesk is down')

    consoleError.mockRestore()
  })

  it('leaves a ticket unclaimed when its run cannot start, so the next check tries it again', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    startFlowRun.mockRejectedValueOnce(new Error('DB down'))

    await runFlowPollOnce()

    expect(claimFlowItem).not.toHaveBeenCalled()
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(3, CHECKED_AT, CHECKED_AT)

    consoleError.mockRestore()
  })

  it('frees the place of a ticket another check claimed while it was being read, so the next ticket can start', async () => {
    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    startFlowRun
      .mockResolvedValueOnce({ run: null, finished: null })
      .mockResolvedValue({ run: { id: 11 }, finished: new Promise(() => {}) })

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(2)
    expect(startFlowRun).toHaveBeenNthCalledWith(2, FLOW, {
      userId: 7,
      trigger: { id: '48217' },
      itemKey: 'ticket:48217',
    })
    expect(claimFlowItem).not.toHaveBeenCalled()
    expect(hasRoomForRun(3)).toBe(false)
  })

  it('starts the next ticket and moves on what it has checked without waiting for a run to end', async () => {
    startFlowRun.mockResolvedValue({ run: { id: 11 }, finished: new Promise(() => {}) })

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(2)
    expect(startFlowRun).toHaveBeenNthCalledWith(1, FLOW, {
      userId: 7,
      trigger: { id: '48213' },
      itemKey: 'ticket:48213',
    })
    expect(startFlowRun).toHaveBeenNthCalledWith(2, FLOW, {
      userId: 7,
      trigger: { id: '48217' },
      itemKey: 'ticket:48217',
    })
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(3, expect.any(Date), CHECKED_AT)
    expect(setFlowCheckedAt.mock.calls[0][1].getTime()).toBeGreaterThan(CHECKED_AT.getTime())
  })

  it('checks at most three flows at a time, and every enabled flow in the end', async () => {
    const releases = []
    let checking = 0
    let mostAtOnce = 0

    listEnabledFlows.mockResolvedValue([3, 4, 5, 6, 7].map(id => ({ ...FLOW, id, userId: id * 10 })))
    findItems.mockImplementation(() => {
      checking++
      mostAtOnce = Math.max(mostAtOnce, checking)

      return new Promise(resolve => {
        releases.push(() => {
          checking--
          resolve({ items: [], checkedUntil: null })
        })
      })
    })

    const polling = runFlowPollOnce()

    await vi.waitFor(() => expect(releases).toHaveLength(3))
    releases.splice(0).forEach(release => release())
    await vi.waitFor(() => expect(releases).toHaveLength(2))
    releases.splice(0).forEach(release => release())
    await polling

    expect(mostAtOnce).toBe(3)
    expect(findItems).toHaveBeenCalledTimes(5)
    expect(findItems.mock.calls.map(([userId]) => userId)).toEqual([30, 40, 50, 60, 70])
  })

  it('leaves a flow still waiting for its turn to the check that listed it, so no flow is checked twice', async () => {
    const releases = []

    listEnabledFlows.mockResolvedValue([3, 4, 5, 6].map(id => ({ ...FLOW, id, userId: id * 10 })))
    findItems.mockImplementation(() => {
      return new Promise(resolve => {
        releases.push(() => resolve({ items: [], checkedUntil: null }))
      })
    })

    const first = runFlowPollOnce()

    await vi.waitFor(() => expect(releases).toHaveLength(3))

    await runFlowPollOnce()

    expect(findItems).toHaveBeenCalledTimes(3)

    releases.splice(0).forEach(release => release())
    await vi.waitFor(() => expect(releases).toHaveLength(1))
    releases.splice(0).forEach(release => release())
    await first

    expect(findItems.mock.calls.map(([userId]) => userId)).toEqual([30, 40, 50, 60])
  })

  it('keeps to three checks at once across ticks, when a tick starts before the last one ends', async () => {
    const releases = new Map()
    let checking = 0
    let mostAtOnce = 0

    listEnabledFlows.mockResolvedValue([3, 4, 5, 6, 7].map(id => ({ ...FLOW, id, userId: id * 10 })))
    findItems.mockImplementation(userId => {
      checking++
      mostAtOnce = Math.max(mostAtOnce, checking)

      return new Promise(resolve => {
        releases.set(userId, () => {
          checking--
          resolve({ items: [], checkedUntil: null })
        })
      })
    })

    const first = runFlowPollOnce()

    await vi.waitFor(() => expect(releases.size).toBe(3))

    releases.get(30)()
    await vi.waitFor(() => expect(releases.has(60)).toBe(true))

    const second = runFlowPollOnce()

    await vi.waitFor(() => expect(listEnabledFlows).toHaveBeenCalledTimes(2))
    expect(listEnabledFlows).toHaveBeenCalledWith()

    expect(checking).toBe(3)
    expect(findEnabledFlow).toHaveBeenCalledTimes(4)
    expect(findEnabledFlow.mock.calls).toEqual([[3], [4], [5], [6]])

    releases.delete(30)
    while (checking > 0) {
      ;[...releases.values()].forEach(release => release())
      releases.clear()
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    await Promise.all([first, second])

    expect(mostAtOnce).toBe(3)
    expect(findItems.mock.calls.map(([userId]) => userId).sort()).toEqual([30, 30, 40, 50, 60, 70])
  })

  it('checks a flow again on the next tick after it could not be read, or its owner could not be told', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const other = { ...FLOW, id: 4, userId: 40 }

    listEnabledFlows.mockResolvedValue([FLOW, other])
    findEnabledFlow.mockRejectedValueOnce(new Error('DB down'))

    await runFlowPollOnce()

    expect(findItems.mock.calls.map(([userId]) => userId)).toEqual([40])

    findItems.mockClear()
    findItems.mockRejectedValue(new Error('Zendesk is down'))
    notifyFlowCannotCheck.mockRejectedValue(new Error('Slack is down'))

    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()

    expect(notifyFlowCannotCheck).toHaveBeenCalledTimes(2)
    expect(notifyFlowCannotCheck.mock.calls).toEqual([
      [FLOW, `${CANNOT_CHECK}Zendesk is down`],
      [other, `${CANNOT_CHECK}Zendesk is down`],
    ])

    findItems.mockClear()

    await runFlowPollOnce()

    expect(findItems.mock.calls.map(([userId]) => userId)).toEqual([7, 40])

    const zendeskDown = [
      ['[flows] Failed to check what starts flow 3:', 'Zendesk is down'],
      ['[flows] Failed to check what starts flow 4:', 'Zendesk is down'],
    ]

    expect(consoleError).toHaveBeenCalledTimes(11)
    expect(consoleError.mock.calls).toEqual([
      ['[flows] Failed to check flow 3:', 'DB down'],
      ...zendeskDown,
      ...zendeskDown,
      ...zendeskDown,
      ['[flows] Failed to check flow 3:', 'Slack is down'],
      ['[flows] Failed to check flow 4:', 'Slack is down'],
      ...zendeskDown,
    ])

    consoleError.mockRestore()
  })

  it('checks each flow as it is when its turn comes, and skips one turned off while it waited', async () => {
    const stillOn = { ...FLOW, id: 4, name: 'Renamed', triggerCheckedAt: new Date('2026-12-21T09:04:00Z') }
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    listEnabledFlows.mockResolvedValue([FLOW, { ...FLOW, id: 4 }])
    findEnabledFlow.mockImplementation(async id => (id === 4 ? stillOn : null))

    await runFlowPollOnce()

    expect(consoleError).not.toHaveBeenCalled()
    expect(findEnabledFlow.mock.calls).toEqual([[3], [4], [4], [4]])
    expect(findItems).toHaveBeenCalledTimes(1)
    expect(findItems).toHaveBeenCalledWith(7, stillOn.graph.blocks[0], stillOn.triggerCheckedAt, {
      watchedSince: stillOn.watchedSince,
    })
    expect(startFlowRun).toHaveBeenCalledTimes(2)
    expect(startFlowRun).toHaveBeenNthCalledWith(1, stillOn, {
      userId: 7,
      trigger: { id: '48213' },
      itemKey: 'ticket:48213',
    })
    expect(startFlowRun).toHaveBeenNthCalledWith(2, stillOn, {
      userId: 7,
      trigger: { id: '48217' },
      itemKey: 'ticket:48217',
    })
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(4, expect.any(Date), stillOn.triggerCheckedAt)

    consoleError.mockRestore()
  })

  it('starts no run for the items left once the flow is turned off during its check', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    findEnabledFlow.mockResolvedValueOnce(FLOW).mockResolvedValueOnce(FLOW).mockResolvedValueOnce(null)

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(1)
    expect(startFlowRun).toHaveBeenCalledWith(FLOW, { userId: 7, trigger: { id: '48213' }, itemKey: 'ticket:48213' })
    expect(claimFlowItem).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it('starts a run with the graph saved during the check, and none once what starts the flow changed', async () => {
    const edited = { ...FLOW, graph: { ...FLOW.graph, lines: [{ id: 'l1', from: 'a', to: 'b' }] } }
    const restarted = { ...FLOW, triggerCheckedAt: new Date('2026-12-21T09:03:00Z') }

    findEnabledFlow.mockResolvedValueOnce(FLOW).mockResolvedValueOnce(edited).mockResolvedValueOnce(restarted)

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(1)
    expect(startFlowRun).toHaveBeenCalledWith(edited, {
      userId: 7,
      trigger: { id: '48213' },
      itemKey: 'ticket:48213',
    })
  })

  it('counts the tries of an item from one again after it dropped out of a check', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    readItem.mockImplementation(async (_userId, item) => {
      if (item.ref === '48213') throw new Error('Gmail answered 503.')
      return { id: item.ref }
    })
    findItems
      .mockResolvedValueOnce({
        items: [
          { key: 'ticket:48213', ref: '48213' },
          { key: 'ticket:48217', ref: '48217' },
        ],
        checkedUntil: null,
      })
      .mockResolvedValueOnce({ items: [{ key: 'ticket:48217', ref: '48217' }], checkedUntil: null })

    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()

    expect(readItem.mock.calls.filter(([, item]) => item.ref === '48213')).toHaveLength(3)
    expect(claimFlowItem).not.toHaveBeenCalled()
    expect(notifyFlowMissed).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it('keeps counting the tries of an item of another flow while checking one that no longer lists it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const other = { ...FLOW, id: 30, userId: 70 }

    listEnabledFlows.mockResolvedValue([FLOW, other])
    readItem.mockImplementation(async (userId, item) => {
      if (userId === 70 && item.ref === '48213') throw new Error('Gmail answered 503.')
      return { id: item.ref }
    })
    findItems.mockImplementation(async userId => {
      if (userId === 70) return { items: [{ key: 'ticket:48213', ref: '48213' }], checkedUntil: null }
      return { items: [{ key: 'ticket:48217', ref: '48217' }], checkedUntil: null }
    })

    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()

    expect(claimFlowItem).toHaveBeenCalledTimes(1)
    expect(claimFlowItem).toHaveBeenCalledWith(30, 'ticket:48213')

    consoleError.mockRestore()
  })

  it('skips a flow that needs a model when the model was taken away while it waited', async () => {
    isChannelConfigured.mockResolvedValueOnce(true).mockResolvedValue(false)

    await runFlowPollOnce()

    expect(findEnabledFlow).toHaveBeenCalledTimes(1)
    expect(findEnabledFlow).toHaveBeenCalledWith(3)
    expect(findItems).not.toHaveBeenCalled()
    expect(startFlowRun).not.toHaveBeenCalled()
  })

  it('skips a flow that came to need a model while it waited, when no model is set up', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }

    isChannelConfigured.mockResolvedValue(false)
    listEnabledFlows.mockResolvedValue([{ ...FLOW, graph: { blocks: [start], lines: [] } }])
    findEnabledFlow.mockResolvedValue(FLOW)

    await runFlowPollOnce()

    expect(findEnabledFlow).toHaveBeenCalledTimes(1)
    expect(findEnabledFlow).toHaveBeenCalledWith(3)
    expect(findItems).not.toHaveBeenCalled()
    expect(startFlowRun).not.toHaveBeenCalled()
  })

  it('takes the place of a run before reading its ticket, so a run started meanwhile from the page has to wait', async () => {
    let readTicket

    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    findItems.mockResolvedValue({ items: [{ key: 'ticket:48213', ref: '48213' }], checkedUntil: null })
    readItem.mockImplementation(() => new Promise(resolve => (readTicket = resolve)))
    startFlowRun.mockResolvedValue({ run: { id: 11 }, finished: new Promise(() => {}) })

    const polling = runFlowPollOnce()

    await vi.waitFor(() => expect(readItem).toHaveBeenCalledTimes(1))
    expect(readItem).toHaveBeenCalledWith(7, { key: 'ticket:48213', ref: '48213' })

    expect(hasRoomForRun(3)).toBe(false)

    readTicket({ id: '48213' })
    await polling

    expect(startFlowRun).toHaveBeenCalledTimes(1)
    expect(startFlowRun).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), {
      userId: 7,
      trigger: { id: '48213' },
      itemKey: 'ticket:48213',
    })
    expect(hasRoomForRun(3)).toBe(false)
  })

  it('frees at once the place of a ticket already claimed, so the next ticket of the check can start', async () => {
    const items = [
      { key: 'ticket:48213', ref: '48213' },
      { key: 'ticket:48217', ref: '48217' },
    ]

    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    findItems.mockResolvedValue({ items, checkedUntil: null })
    isFlowItemClaimed.mockResolvedValueOnce(true).mockResolvedValue(false)
    startFlowRun.mockResolvedValue({ run: { id: 11 }, finished: new Promise(() => {}) })

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(1)
    expect(startFlowRun).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), {
      userId: 7,
      trigger: { id: items[1].ref },
      itemKey: items[1].key,
    })
  })

  it('frees the place of a ticket that could not be read', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    findItems.mockResolvedValue({ items: [{ key: 'ticket:48213', ref: '48213' }], checkedUntil: null })
    readItem.mockRejectedValue(new Error('Ticket deleted'))

    await runFlowPollOnce()

    await vi.waitFor(() => expect(hasRoomForRun(3)).toBe(true))
    expect(startFlowRun).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it('starts at most three runs of a flow at once, each counted until it ends or stops to wait for someone', async () => {
    let settleRuns
    const runsSettle = new Promise(resolve => {
      settleRuns = resolve
    })
    const items = ['1', '2', '3', '4', '5'].map(ref => ({ key: `ticket:${ref}`, ref }))

    findItems.mockResolvedValue({ items, checkedUntil: null })
    startFlowRun.mockResolvedValue({ run: { id: 11 }, finished: runsSettle })

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(3)
    expect(startFlowRun.mock.calls.map(([, { trigger }]) => trigger.id)).toEqual(['1', '2', '3'])
    expect(isFlowItemClaimed).toHaveBeenCalledTimes(3)
    expect(isFlowItemClaimed.mock.calls).toEqual([
      [3, 'ticket:1'],
      [3, 'ticket:2'],
      [3, 'ticket:3'],
    ])
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(3, CHECKED_AT, CHECKED_AT)

    settleRuns()
    await runsSettle

    isFlowItemClaimed.mockImplementation(async (_flowId, key) => !['ticket:4', 'ticket:5'].includes(key))

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(5)
    expect(startFlowRun.mock.calls.slice(3).map(([, { trigger }]) => trigger.id)).toEqual(['4', '5'])
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(2)
    expect(setFlowCheckedAt).toHaveBeenNthCalledWith(2, 3, expect.any(Date), CHECKED_AT)
    expect(setFlowCheckedAt.mock.calls[1][1].getTime()).toBeGreaterThan(CHECKED_AT.getTime())
  })

  it('counts the runs that go on after an answer in the three, and checks the flows without waiting for them', async () => {
    let settleRuns
    const runsSettle = new Promise(resolve => {
      settleRuns = resolve
    })
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }
    const graph = { blocks: [start, { id: 'b', type: FLOW_AGENT_BLOCK }], lines: [] }

    continueFlowRun.mockReturnValue(runsSettle)
    listAnsweredFlowRuns.mockResolvedValue([11, 12, 13, 14].map(id => ({ id, flowId: 3, graph })))
    findItems.mockResolvedValue({ items: [{ key: 'ticket:1', ref: '1' }], checkedUntil: null })

    await runFlowPollOnce()

    expect(continueFlowRun).toHaveBeenCalledTimes(3)
    expect(continueFlowRun.mock.calls).toEqual([[11], [12], [13]])
    expect(startFlowRun).not.toHaveBeenCalled()
    expect(findItems).toHaveBeenCalledTimes(1)
    expect(findItems).toHaveBeenCalledWith(7, start, CHECKED_AT, { watchedSince: FLOW.watchedSince })
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(3, CHECKED_AT, CHECKED_AT)

    settleRuns()
    await runsSettle

    listAnsweredFlowRuns.mockResolvedValue([{ id: 14, flowId: 3, graph }])

    await runFlowPollOnce()

    expect(continueFlowRun).toHaveBeenCalledTimes(4)
    expect(continueFlowRun.mock.calls).toEqual([[11], [12], [13], [14]])
  })

  it('counts a run that goes on after an answer given on the web or in a direct message in the three of its flow', async () => {
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }

    continueFlowRun.mockReturnValue(new Promise(() => {}))

    await Promise.all([11, 12, 13, 14].map(id => continueAnsweredRun({ id, flowId: 3, graph })))

    findItems.mockResolvedValue({ items: [{ key: 'ticket:1', ref: '1' }], checkedUntil: null })

    await runFlowPollOnce()

    expect(continueFlowRun).toHaveBeenCalledTimes(3)
    expect(continueFlowRun.mock.calls).toEqual([[11], [12], [13]])
    expect(startFlowRun).not.toHaveBeenCalled()
  })

  it('frees the place of a run that has not ended after half an hour, so a stuck run does not hold the flow', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    const items = ['1', '2', '3', '4'].map(ref => ({ key: `ticket:${ref}`, ref }))

    findItems.mockResolvedValue({ items, checkedUntil: null })
    startFlowRun.mockResolvedValue({ run: { id: 11 }, finished: new Promise(() => {}) })

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(3)
    expect(startFlowRun.mock.calls.map(([, { trigger }]) => trigger.id)).toEqual(['1', '2', '3'])

    await vi.advanceTimersByTimeAsync(30 * 60_000)

    isFlowItemClaimed.mockImplementation(async (_flowId, key) => key !== 'ticket:4')

    await runFlowPollOnce()

    expect(startFlowRun).toHaveBeenCalledTimes(4)
    expect(startFlowRun.mock.calls[3][1].trigger.id).toBe('4')
  })

  it('skips a ticket that keeps failing after three tries and tells the owner, so the check time moves on', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    readItem.mockImplementation(async (_userId, item) => {
      if (item.ref === '48213') throw new Error('Ticket deleted')
      return { id: item.ref }
    })

    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()

    expect(claimFlowItem).toHaveBeenCalledTimes(1)
    expect(claimFlowItem).toHaveBeenCalledWith(3, 'ticket:48213')
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(3)
    expect(setFlowCheckedAt.mock.calls).toEqual([
      [3, CHECKED_AT, CHECKED_AT],
      [3, CHECKED_AT, CHECKED_AT],
      [3, expect.any(Date), CHECKED_AT],
    ])
    expect(setFlowCheckedAt.mock.calls[2][1].getTime()).toBeGreaterThan(CHECKED_AT.getTime())
    expect(consoleError).toHaveBeenCalledTimes(4)
    expect(consoleError.mock.calls).toEqual([
      ['[flows] Failed to run flow 3 on ticket:48213:', 'Ticket deleted'],
      ['[flows] Failed to run flow 3 on ticket:48213:', 'Ticket deleted'],
      ['[flows] Failed to run flow 3 on ticket:48213:', 'Ticket deleted'],
      ['[flows] Flow 3 skips ticket:48213 after 3 failed tries.'],
    ])
    expect(notifyFlowMissed).toHaveBeenCalledTimes(1)
    expect(notifyFlowMissed).toHaveBeenCalledWith(
      FLOW,
      'It gave up on 48213 after 3 failed tries, so no run started for it. The last error was: Ticket deleted'
    )

    consoleError.mockRestore()
  })

  it('tells the owner once per check about every item it gave up on, not once per item', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    readItem.mockRejectedValue(new Error('Zendesk answered 429.'))

    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()

    expect(notifyFlowMissed).toHaveBeenCalledTimes(1)
    expect(notifyFlowMissed).toHaveBeenCalledWith(
      FLOW,
      'It gave up on 48213, 48217 after 3 failed tries, so no run started for them. The last error was: Zendesk answered 429.'
    )

    consoleError.mockRestore()
  })

  it('goes on with the other answered runs when one cannot go on', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }

    listAnsweredFlowRuns.mockResolvedValue([
      { id: 11, flowId: 3, graph },
      { id: 12, flowId: 3, graph },
    ])
    continueFlowRun.mockRejectedValueOnce(new Error('No saved state'))

    await runFlowPollOnce()

    expect(continueFlowRun).toHaveBeenCalledTimes(2)
    expect(continueFlowRun.mock.calls).toEqual([[11], [12]])
    await vi.waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith('[flows] Failed to go on with answered run 11:', 'No saved state')
      expect(consoleError).toHaveBeenCalledTimes(1)
    })

    consoleError.mockRestore()
  })

  it('checks again from the first ticket it could not check', async () => {
    const uncheckedSince = new Date('2026-12-21T09:02:00Z')

    findItems.mockResolvedValue({ items: [], checkedUntil: null, retryFrom: uncheckedSince })

    await runFlowPollOnce()

    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(3, uncheckedSince, CHECKED_AT)
  })

  it('moves on after three checks in a row could not read every ticket, and tells the owner a message may be missed', async () => {
    const uncheckedSince = new Date('2026-12-21T09:02:00Z')

    findItems.mockResolvedValue({ items: [], checkedUntil: null, retryFrom: uncheckedSince })

    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()
    await runFlowPollOnce()

    expect(setFlowCheckedAt.mock.calls).toEqual([
      [3, uncheckedSince, CHECKED_AT],
      [3, uncheckedSince, CHECKED_AT],
      [3, expect.any(Date), CHECKED_AT],
      [3, uncheckedSince, CHECKED_AT],
    ])
    expect(setFlowCheckedAt.mock.calls[2][1]).not.toEqual(uncheckedSince)
    expect(notifyFlowMissed).toHaveBeenCalledTimes(1)
    expect(notifyFlowMissed).toHaveBeenCalledWith(
      FLOW,
      'Some tickets of its Zendesk view could not be read for 3 checks in a row, about 10 minutes, so a customer message from that time may not have started a run. Look for it in the view.'
    )
  })

  it('starts counting again once a check reads every ticket', async () => {
    const uncheckedSince = new Date('2026-12-21T09:02:00Z')
    const held = { items: [], checkedUntil: null, retryFrom: uncheckedSince }

    findItems
      .mockResolvedValueOnce(held)
      .mockResolvedValueOnce(held)
      .mockResolvedValueOnce({ items: [], checkedUntil: null, retryFrom: null })
      .mockResolvedValue(held)

    for (let check = 0; check < 5; check++) await runFlowPollOnce()

    expect(setFlowCheckedAt.mock.calls).toEqual([
      [3, uncheckedSince, CHECKED_AT],
      [3, uncheckedSince, CHECKED_AT],
      [3, expect.any(Date), CHECKED_AT],
      [3, uncheckedSince, CHECKED_AT],
      [3, uncheckedSince, CHECKED_AT],
    ])
    expect(setFlowCheckedAt.mock.calls[2][1]).not.toEqual(uncheckedSince)
  })

  it('leaves the owner alone when the flow changed while it was being checked, so the old view does not turn it off', async () => {
    findItems.mockResolvedValue({
      items: [
        { key: 'ticket:48213', ref: '48213' },
        { key: 'ticket:48217', ref: '48217' },
      ],
      checkedUntil: null,
      tooBig: 'Its Zendesk view is too big.',
    })
    turnFlowOff.mockResolvedValue(false)

    await runFlowPollOnce()

    expect(turnFlowOff).toHaveBeenCalledTimes(1)
    expect(turnFlowOff).toHaveBeenCalledWith(3, CHECKED_AT)
    expect(notifyFlowTurnedOff).not.toHaveBeenCalled()
    expect(startFlowRun).not.toHaveBeenCalled()
  })

  it('counts again from one when the flow starts holding at another time, as after an edit', async () => {
    const first = new Date('2026-12-21T09:02:00Z')
    const afterEdit = new Date('2026-12-21T10:00:00Z')

    findItems
      .mockResolvedValueOnce({ items: [], checkedUntil: null, retryFrom: first })
      .mockResolvedValueOnce({ items: [], checkedUntil: null, retryFrom: first })
      .mockResolvedValue({ items: [], checkedUntil: null, retryFrom: afterEdit })

    for (let check = 0; check < 3; check++) await runFlowPollOnce()

    expect(setFlowCheckedAt.mock.calls).toEqual([
      [3, first, CHECKED_AT],
      [3, first, CHECKED_AT],
      [3, afterEdit, CHECKED_AT],
    ])
    expect(notifyFlowMissed).not.toHaveBeenCalled()
  })

  it('turns the flow off and tells its owner when its view holds more than it can read, without starting a run', async () => {
    const tooBig = 'Its Zendesk view holds more tickets than a flow can read at once.'

    findItems.mockResolvedValue({
      items: [
        { key: 'ticket:48213', ref: '48213' },
        { key: 'ticket:48217', ref: '48217' },
      ],
      checkedUntil: null,
      tooBig,
    })
    turnFlowOff.mockResolvedValue(true)

    await runFlowPollOnce()

    expect(turnFlowOff).toHaveBeenCalledTimes(1)
    expect(turnFlowOff).toHaveBeenCalledWith(3, CHECKED_AT)
    expect(notifyFlowTurnedOff).toHaveBeenCalledTimes(1)
    expect(notifyFlowTurnedOff).toHaveBeenCalledWith(FLOW, tooBig)
    expect(startFlowRun).not.toHaveBeenCalled()
    expect(setFlowCheckedAt).not.toHaveBeenCalled()
  })

  it('does not check a flow again while the last check is still going', async () => {
    let release
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }

    findItems.mockReturnValueOnce(new Promise(resolve => (release = resolve)))

    const first = runFlowPollOnce()
    await vi.waitFor(() => expect(findItems).toHaveBeenCalledTimes(1))

    await runFlowPollOnce()
    release({ items: [], checkedUntil: null })
    await first

    expect(findItems).toHaveBeenCalledTimes(1)
    expect(findItems).toHaveBeenCalledWith(7, start, CHECKED_AT, { watchedSince: FLOW.watchedSince })
  })

  it('tells the owner once when a flow fails three checks in a row, and again only after a check worked', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const broken = new Error('Zendesk is not connected.')

    findItems
      .mockRejectedValueOnce(broken)
      .mockRejectedValueOnce(broken)
      .mockRejectedValueOnce(broken)
      .mockRejectedValueOnce(broken)
      .mockResolvedValueOnce({ items: [], checkedUntil: null })
      .mockRejectedValueOnce(broken)
      .mockRejectedValueOnce(broken)
      .mockRejectedValueOnce(broken)

    for (let check = 0; check < 8; check++) await runFlowPollOnce()

    expect(notifyFlowCannotCheck).toHaveBeenCalledTimes(2)
    expect(notifyFlowCannotCheck.mock.calls).toEqual(
      Array(2).fill([expect.objectContaining({ id: 3 }), `${CANNOT_CHECK}Zendesk is not connected.`])
    )
    expect(consoleError).toHaveBeenCalledTimes(7)
    expect(consoleError.mock.calls).toEqual(
      Array(7).fill(['[flows] Failed to check what starts flow 3:', 'Zendesk is not connected.'])
    )

    consoleError.mockRestore()
  })

  it('starts counting the failed checks again for a flow turned off and on in between', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }

    findItems.mockRejectedValue(new Error('Zendesk is not connected.'))
    listEnabledFlows
      .mockResolvedValueOnce([FLOW])
      .mockResolvedValueOnce([FLOW])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([FLOW])

    for (let check = 0; check < 4; check++) await runFlowPollOnce()

    expect(findItems).toHaveBeenCalledTimes(3)
    expect(findItems.mock.calls).toEqual(Array(3).fill([7, start, CHECKED_AT, { watchedSince: FLOW.watchedSince }]))
    expect(notifyFlowCannotCheck).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it('logs when what starts a flow cannot be checked', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    findItems.mockRejectedValue(new Error('Could not read the Zendesk view "Inbox"'))

    await runFlowPollOnce()

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '[flows] Failed to check what starts flow 3:',
      'Could not read the Zendesk view "Inbox"'
    )
    expect(setFlowCheckedAt).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it('without a model, holds the answered runs and the flows that need one, and goes on with the rest', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }
    const withoutModel = {
      id: 4,
      userId: 7,
      graph: { blocks: [start, { id: 'b', type: FLOW_SLACK_MESSAGE_BLOCK }], lines: [] },
      triggerCheckedAt: CHECKED_AT,
      watchedSince: new Date('2026-12-20T18:00:00Z'),
    }
    const withBot = {
      id: 5,
      userId: 7,
      graph: { blocks: [start, { id: 'b', type: FLOW_BOT_BLOCK }], lines: [] },
      triggerCheckedAt: CHECKED_AT,
      watchedSince: new Date('2026-12-20T18:00:00Z'),
    }

    isChannelConfigured.mockResolvedValue(false)
    listAnsweredFlowRuns.mockResolvedValue([
      { id: 11, flowId: 5, graph: withBot.graph },
      { id: 12, flowId: 4, graph: withoutModel.graph },
    ])
    listEnabledFlows.mockResolvedValue([FLOW, withoutModel, withBot])
    findItems.mockResolvedValue({ items: [], checkedUntil: null })

    await runFlowPollOnce()

    expect(isChannelConfigured).toHaveBeenCalledTimes(1)
    expect(isChannelConfigured).toHaveBeenCalledWith(LLM_CHANNEL_BOTS)
    expect(continueFlowRun).toHaveBeenCalledTimes(1)
    expect(continueFlowRun).toHaveBeenCalledWith(12)
    expect(setFlowCheckedAt).toHaveBeenCalledTimes(1)
    expect(setFlowCheckedAt).toHaveBeenCalledWith(4, expect.any(Date), CHECKED_AT)
  })
})

describe('trackRun', () => {
  beforeEach(() => {
    _resetFlowPollerForTests()
  })

  it('frees the place of a start that never became a run', async () => {
    trackRun(3, Promise.resolve(undefined))
    trackRun(3, Promise.resolve(null))
    trackRun(3, new Promise(() => {}))

    expect(hasRoomForRun(3)).toBe(false)
    await vi.waitFor(() => expect(hasRoomForRun(3)).toBe(true))
  })

  it('keeps three places for the tests of a flow, apart from the three of its runs', () => {
    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))

    expect(hasRoomForRun(3)).toBe(false)
    expect(hasRoomForRun(3, { isTest: true })).toBe(true)

    trackRun(3, new Promise(() => {}), { isTest: true })
    trackRun(3, new Promise(() => {}), { isTest: true })
    trackRun(3, new Promise(() => {}), { isTest: true })

    expect(hasRoomForRun(3, { isTest: true })).toBe(false)
    expect(hasRoomForRun(4, { isTest: true })).toBe(true)
  })

  it('leaves the places of the runs of a flow free while its tests take all of theirs', () => {
    trackRun(3, new Promise(() => {}), { isTest: true })
    trackRun(3, new Promise(() => {}), { isTest: true })
    trackRun(3, new Promise(() => {}), { isTest: true })

    expect(hasRoomForRun(3, { isTest: true })).toBe(false)
    expect(hasRoomForRun(3)).toBe(true)
  })

  it('frees the place of a test that ended among the tests of its flow', async () => {
    trackRun(3, new Promise(() => {}), { isTest: true })
    trackRun(3, new Promise(() => {}), { isTest: true })
    trackRun(3, Promise.resolve(), { isTest: true })

    expect(hasRoomForRun(3, { isTest: true })).toBe(false)
    await vi.waitFor(() => expect(hasRoomForRun(3, { isTest: true })).toBe(true))
  })
})

describe('continueAnsweredRun', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    _resetFlowPollerForTests()
    isChannelConfigured.mockResolvedValue(true)
    continueFlowRun.mockResolvedValue()
  })

  it('goes on with a test answered in the side panel in the test places of its flow, while its runs take all three', async () => {
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }

    continueFlowRun.mockReturnValue(new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))

    await continueAnsweredRun({ id: 21, flowId: 3, graph, isTest: true })
    await continueAnsweredRun({ id: 22, flowId: 3, graph, isTest: true })
    await continueAnsweredRun({ id: 23, flowId: 3, graph, isTest: true })
    await continueAnsweredRun({ id: 24, flowId: 3, graph, isTest: true })

    expect(continueFlowRun).toHaveBeenCalledTimes(3)
    expect(continueFlowRun.mock.calls).toEqual([[21], [22], [23]])
  })

  it('holds a run answered on the web or in a direct message while its flow needs a model and there is none', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }
    const graph = { blocks: [start, { id: 'b', type: FLOW_AGENT_BLOCK }], lines: [] }
    const withoutModel = { blocks: [start, { id: 'b', type: FLOW_SLACK_MESSAGE_BLOCK }], lines: [] }

    isChannelConfigured.mockResolvedValue(false)

    await continueAnsweredRun({ id: 11, flowId: 3, graph })
    await continueAnsweredRun({ id: 12, flowId: 4, graph: withoutModel })

    expect(continueFlowRun).toHaveBeenCalledTimes(1)
    expect(continueFlowRun).toHaveBeenCalledWith(12)
  })

  it('logs an answered run that cannot go on because the model could not be checked', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }

    isChannelConfigured.mockRejectedValue(new Error('DB down'))

    await continueAnsweredRun({ id: 11, flowId: 3, graph })

    expect(continueFlowRun).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to go on with answered run 11:', 'DB down')

    consoleError.mockRestore()
  })
})

describe('startFlowPoller', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetFlowPollerForTests()
    isChannelConfigured.mockResolvedValue(true)
    listAnsweredFlowRuns.mockResolvedValue([])
    listEnabledFlows.mockResolvedValue([])
  })

  afterEach(() => {
    stopFlowPoller()
  })

  it('goes on with the runs a restart interrupted, checks the flows and does not start twice', async () => {
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }

    resumeInterruptedFlowRuns.mockResolvedValue([])

    await startFlowPoller()
    await startFlowPoller()

    await vi.waitFor(() => expect(listEnabledFlows).toHaveBeenCalledTimes(1))
    expect(listEnabledFlows).toHaveBeenCalledWith()

    const [[canResume]] = resumeInterruptedFlowRuns.mock.calls

    expect(resumeInterruptedFlowRuns).toHaveBeenCalledTimes(1)
    expect(canResume({ id: 11, flowId: 3, graph })).toBe(true)
  })

  it('holds an interrupted run that needs a model while there is none, and goes on with it once there is one', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
    }
    const withoutModel = { blocks: [start, { id: 'b', type: FLOW_SLACK_MESSAGE_BLOCK }], lines: [] }
    const interrupted = [
      { id: 11, flowId: 3, graph: { blocks: [start, { id: 'b', type: FLOW_AGENT_BLOCK }], lines: [] } },
      { id: 12, flowId: 4, graph: withoutModel },
    ]
    const resumedIds = []

    isChannelConfigured.mockResolvedValue(false)
    resumeInterruptedFlowRuns.mockImplementation(async canResume => {
      const runs = interrupted.filter(run => !resumedIds.flat().includes(run.id) && canResume(run))

      resumedIds.push(runs.map(run => run.id))

      return runs.map(run => ({ run, finished: Promise.resolve() }))
    })

    await startFlowPoller()

    await vi.waitFor(() => expect(listAnsweredFlowRuns).toHaveBeenCalledTimes(1))
    expect(listAnsweredFlowRuns).toHaveBeenCalledWith()

    isChannelConfigured.mockResolvedValue(true)

    await runFlowPollOnce()

    expect(resumeInterruptedFlowRuns).toHaveBeenCalledTimes(2)
    expect(resumeInterruptedFlowRuns).toHaveBeenCalledWith(expect.any(Function))
    expect(resumedIds).toEqual([[12], [11]])
  })

  it('counts the runs a restart interrupted in the three of their flow, so an answered run of that flow waits', async () => {
    const holding = new Promise(() => {})
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }
    const interrupted = [11, 12, 13].map(id => ({ id, flowId: 3, graph }))

    resumeInterruptedFlowRuns.mockImplementation(async canResume => {
      await new Promise(resolve => setTimeout(resolve, SLOW_RESUME_MS))

      return interrupted.filter(run => canResume(run)).map(run => ({ run, finished: holding }))
    })
    listAnsweredFlowRuns.mockResolvedValue([{ id: 14, flowId: 3, graph }])

    await startFlowPoller()

    await vi.waitFor(() => expect(listEnabledFlows).toHaveBeenCalledTimes(1))
    expect(listEnabledFlows).toHaveBeenCalledWith()
    expect(listAnsweredFlowRuns).toHaveBeenCalledTimes(1)
    expect(listAnsweredFlowRuns).toHaveBeenCalledWith()
    expect(continueFlowRun).not.toHaveBeenCalled()
  })

  it('goes on with at most three interrupted runs of a flow after a restart, and with the rest as runs end', async () => {
    const ends = []
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }
    const interrupted = [11, 12, 13, 14].map(id => ({ id, flowId: 3, graph }))
    const resumedIds = []

    resumeInterruptedFlowRuns.mockImplementation(async canResume => {
      const runs = interrupted.filter(run => !resumedIds.flat().includes(run.id) && canResume(run))

      resumedIds.push(runs.map(run => run.id))

      return runs.map(run => ({ run, finished: new Promise(resolve => ends.push(resolve)) }))
    })

    await startFlowPoller()

    await vi.waitFor(() => expect(listEnabledFlows).toHaveBeenCalledTimes(1))
    expect(listEnabledFlows).toHaveBeenCalledWith()

    await runFlowPollOnce()

    expect(resumedIds).toEqual([[11, 12, 13], []])

    ends[0]()
    await vi.waitFor(() => expect(hasRoomForRun(3)).toBe(true))

    await runFlowPollOnce()

    expect(resumedIds).toEqual([[11, 12, 13], [], [14]])
    expect(hasRoomForRun(3)).toBe(false)
  })

  it('goes on with the tests a restart interrupted in the test places of their flow, apart from its runs', async () => {
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }
    const interrupted = [11, 12, 13, 14].map(id => ({ id, flowId: 3, graph, isTest: true }))
    const resumedIds = []
    let endTests

    const testsEnd = new Promise(resolve => (endTests = resolve))

    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    trackRun(3, new Promise(() => {}))
    resumeInterruptedFlowRuns.mockImplementation(async canResume => {
      const runs = interrupted.filter(run => !resumedIds.flat().includes(run.id) && canResume(run))

      resumedIds.push(runs.map(run => run.id))

      return runs.map(run => ({ run, finished: testsEnd }))
    })

    await startFlowPoller()

    await vi.waitFor(() => expect(listEnabledFlows).toHaveBeenCalledTimes(1))
    expect(listEnabledFlows).toHaveBeenCalledWith()

    expect(resumedIds).toEqual([[11, 12, 13]])
    expect(hasRoomForRun(3, { isTest: true })).toBe(false)

    endTests()

    await vi.waitFor(() => expect(hasRoomForRun(3, { isTest: true })).toBe(true))
    expect(hasRoomForRun(3)).toBe(false)
  })

  it('looks for runs left running at every check, so one that nothing runs any more goes on without a restart', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '1', title: 'Inbox' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }
    const resumedIds = []
    let leftRunning = []

    resumeInterruptedFlowRuns
      .mockRejectedValueOnce(new Error('Connection lost'))
      .mockImplementation(async canResume => {
        const runs = leftRunning.filter(run => canResume(run))

        leftRunning = []
        resumedIds.push(runs.map(run => run.id))

        return runs.map(run => ({ run, finished: Promise.resolve() }))
      })

    await startFlowPoller()

    await vi.waitFor(() => expect(listEnabledFlows).toHaveBeenCalledTimes(1))
    expect(listEnabledFlows).toHaveBeenCalledWith()

    await runFlowPollOnce()

    leftRunning = [{ id: 11, flowId: 3, graph }]

    await runFlowPollOnce()

    expect(resumeInterruptedFlowRuns).toHaveBeenCalledTimes(3)
    expect(resumeInterruptedFlowRuns).toHaveBeenCalledWith(expect.any(Function))
    expect(resumedIds).toEqual([[], [11]])
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to go on with interrupted runs:', 'Connection lost')

    consoleError.mockRestore()
  })

  it('logs a resumed run that fails, without stopping the poller', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    resumeInterruptedFlowRuns.mockResolvedValue([
      { run: { id: 11, flowId: 3 }, finished: Promise.reject(new Error('Gone')) },
    ])

    await startFlowPoller()

    await vi.waitFor(() => expect(listEnabledFlows).toHaveBeenCalledTimes(1))
    expect(listEnabledFlows).toHaveBeenCalledWith()
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to go on with interrupted run 11:', 'Gone')

    consoleError.mockRestore()
  })

  it('logs when going on with interrupted runs or a check fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    resumeInterruptedFlowRuns.mockRejectedValue(new Error('No saved state'))
    answerLateFlowAsks.mockRejectedValue(new Error('DB down'))

    await startFlowPoller()

    await vi.waitFor(() => expect(consoleError).toHaveBeenCalledWith('[flows] Poll failed:', 'DB down'))
    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith('[flows] Failed to go on with interrupted runs:', 'No saved state')

    consoleError.mockRestore()
  })
})

describe('stopFlowPoller', () => {
  it('does nothing when the poller is not running', () => {
    expect(() => stopFlowPoller()).not.toThrow()
  })
})
