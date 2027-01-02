import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  FLOW_APPROVAL_BLOCK,
  FLOW_BOT_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_OUT_PORT,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_BUG,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_TEMPLATES_KEY,
  FLOW_TICKET_MODE,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_WEEKDAYS,
} from '../constants.js'

vi.mock('../db/app-config.js', () => ({ getConfigValue: vi.fn(), setConfigValue: vi.fn() }))

const { getConfigValue, setConfigValue } = await import('../db/app-config.js')
const { addFlowTemplate, listFlowTemplates, removeFlowTemplate } = await import('./templates.js')

const TEMPLATE_ID_RE = /^[a-f0-9]{8}$/
const SLOW_SAVE_MS = 5

beforeEach(() => {
  vi.clearAllMocks()
})

describe('flow templates', () => {
  it('lists none until an admin shares one', async () => {
    const template = {
      id: 'a1b2c3d4',
      name: 'Legal replies',
      about: 'Answers legal emails.',
      graph: { blocks: [], lines: [] },
    }

    getConfigValue.mockResolvedValueOnce(null).mockResolvedValueOnce([template])

    expect(await listFlowTemplates()).toEqual([])
    expect(await listFlowTemplates()).toEqual([template])
    expect(getConfigValue).toHaveBeenCalledTimes(2)
    expect(getConfigValue).toHaveBeenCalledWith(FLOW_TEMPLATES_KEY)
  })

  it('adds a template with a new id after the ones already shared', async () => {
    const graph = { blocks: [], lines: [] }
    const template = { id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph }

    getConfigValue.mockResolvedValue([template])

    const added = await addFlowTemplate({ name: 'Ops digest', about: 'Sums up the day.', graph })

    expect(added).toEqual({
      id: expect.stringMatching(TEMPLATE_ID_RE),
      name: 'Ops digest',
      about: 'Sums up the day.',
      graph,
    })
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith(FLOW_TEMPLATES_KEY, [template, added])
  })

  it('keeps every template when two admins share one at the same time', async () => {
    const graph = { blocks: [], lines: [] }
    const template = { id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph }
    let stored = [template]

    getConfigValue.mockImplementation(async () => stored)
    setConfigValue.mockImplementation(async (key, value) => {
      await new Promise(resolve => setTimeout(resolve, SLOW_SAVE_MS))
      stored = value
    })

    const added = await Promise.all([
      addFlowTemplate({ name: 'Ops digest', about: 'Sums up the day.', graph }),
      addFlowTemplate({ name: 'Refund check', about: 'Checks a refund.', graph }),
    ])

    expect(setConfigValue).toHaveBeenCalledTimes(2)
    expect(setConfigValue.mock.calls).toEqual([
      [FLOW_TEMPLATES_KEY, [template, added[0]]],
      [FLOW_TEMPLATES_KEY, [template, ...added]],
    ])
    expect(stored).toEqual([template, ...added])
  })

  it('goes on with the next change when one fails', async () => {
    const template = {
      id: 'a1b2c3d4',
      name: 'Legal replies',
      about: 'Answers legal emails.',
      graph: { blocks: [], lines: [] },
    }

    getConfigValue.mockResolvedValue([template])
    setConfigValue.mockRejectedValueOnce(new Error('Database is down')).mockResolvedValueOnce()

    const results = await Promise.allSettled([removeFlowTemplate('a1b2c3d4'), removeFlowTemplate('a1b2c3d4')])

    expect(results.map(result => result.status)).toEqual(['rejected', 'fulfilled'])
    expect(setConfigValue).toHaveBeenCalledTimes(2)
    expect(setConfigValue.mock.calls).toEqual([
      [FLOW_TEMPLATES_KEY, []],
      [FLOW_TEMPLATES_KEY, []],
    ])
  })

  it('removes a template and says when there was none with that id', async () => {
    const template = {
      id: 'a1b2c3d4',
      name: 'Legal replies',
      about: 'Answers legal emails.',
      graph: { blocks: [], lines: [] },
    }

    getConfigValue.mockResolvedValue([template])

    expect(await removeFlowTemplate('a1b2c3d4')).toBe(true)
    expect(await removeFlowTemplate('ffffffff')).toBe(false)
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith(FLOW_TEMPLATES_KEY, [])
  })

  it('keeps out the picks and the people that belong to whoever shared the flow', async () => {
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          values: { view: { id: '360001', title: 'Urgent' }, mode: FLOW_TICKET_MODE },
        },
        { id: 'b', type: FLOW_BOT_BLOCK, values: { bot: { id: '7', title: 'Legal bot' }, prompt: 'Check it' } },
        { id: 'c', type: FLOW_GUARD_BLOCK, values: { guard: { id: 'pii', title: 'PII' }, text: '@b.answer' } },
        {
          id: 'd',
          type: FLOW_SHORTCUT_STORY_BLOCK,
          values: { how: FLOW_SHORTCUT_BUG, team: { id: 'uuid', title: 'Ops' }, text: 'x' },
        },
        { id: 'e', type: FLOW_APPROVAL_BLOCK, values: { who: 'lead@example.com', text: 'Send it?' } },
        { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, values: { channel: 'support', text: 'Done' } },
        {
          id: 'g',
          type: FLOW_SCHEDULE_BLOCK,
          values: { repeats: SCHEDULE_WEEKDAYS, at: '09:00', timezone: 'Europe/Madrid' },
        },
      ],
      lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }],
    }

    getConfigValue.mockResolvedValue([{ id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph }])

    const added = await addFlowTemplate({ name: 'Ops digest', about: 'Sums up the day.', graph })
    const [listed] = await listFlowTemplates()

    expect(added.graph.blocks.map(block => block.values)).toEqual([
      { view: null, mode: FLOW_TICKET_MODE },
      { bot: null, prompt: 'Check it' },
      { guard: null, text: '@b.answer' },
      { how: FLOW_SHORTCUT_BUG, team: null, text: 'x' },
      { who: '', text: 'Send it?' },
      { channel: 'support', text: 'Done' },
      { repeats: SCHEDULE_WEEKDAYS, at: '09:00', timezone: '' },
    ])
    expect(added.graph.lines).toEqual(graph.lines)
    expect(listed.graph).toEqual(added.graph)
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue.mock.calls[0][1][1].graph).toEqual(added.graph)
  })
})
