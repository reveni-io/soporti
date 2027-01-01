import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/app-config.js', () => ({ getConfigValue: vi.fn(), setConfigValue: vi.fn() }))

const { getConfigValue, setConfigValue } = await import('../db/app-config.js')
const { addFlowTemplate, listFlowTemplates, removeFlowTemplate } = await import('./templates.js')

const TEMPLATES_KEY = 'flow_templates'
const TEMPLATE_ID_RE = /^[a-f0-9]{8}$/
const GRAPH = { blocks: [], lines: [] }
const STORED = { id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph: GRAPH }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('flow templates', () => {
  it('lists none until an admin shares one', async () => {
    getConfigValue.mockResolvedValueOnce(null).mockResolvedValueOnce([STORED])

    expect(await listFlowTemplates()).toEqual([])
    expect(await listFlowTemplates()).toEqual([STORED])
    expect(getConfigValue).toHaveBeenCalledTimes(2)
    expect(getConfigValue).toHaveBeenCalledWith(TEMPLATES_KEY)
  })

  it('adds a template with a new id after the ones already shared', async () => {
    getConfigValue.mockResolvedValue([STORED])

    const added = await addFlowTemplate({ name: 'Ops digest', about: 'Sums up the day.', graph: GRAPH })

    expect(added).toEqual({
      id: expect.stringMatching(TEMPLATE_ID_RE),
      name: 'Ops digest',
      about: 'Sums up the day.',
      graph: GRAPH,
    })
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith(TEMPLATES_KEY, [STORED, added])
  })

  it('keeps every template when two admins share one at the same time', async () => {
    let stored = [STORED]
    getConfigValue.mockImplementation(async () => stored)
    setConfigValue.mockImplementation(async (key, value) => {
      await new Promise(resolve => setTimeout(resolve, 5))
      stored = value
    })

    const added = await Promise.all([
      addFlowTemplate({ name: 'Ops digest', about: 'Sums up the day.', graph: GRAPH }),
      addFlowTemplate({ name: 'Refund check', about: 'Checks a refund.', graph: GRAPH }),
    ])

    expect(setConfigValue).toHaveBeenCalledTimes(2)
    expect(setConfigValue.mock.calls).toEqual([
      [TEMPLATES_KEY, [STORED, added[0]]],
      [TEMPLATES_KEY, [STORED, ...added]],
    ])
    expect(stored).toEqual([STORED, ...added])
  })

  it('goes on with the next change when one fails', async () => {
    getConfigValue.mockResolvedValue([STORED])
    setConfigValue.mockRejectedValueOnce(new Error('Database is down')).mockResolvedValueOnce()

    const results = await Promise.allSettled([removeFlowTemplate('a1b2c3d4'), removeFlowTemplate('a1b2c3d4')])

    expect(results.map(result => result.status)).toEqual(['rejected', 'fulfilled'])
    expect(setConfigValue).toHaveBeenCalledTimes(2)
    expect(setConfigValue).toHaveBeenLastCalledWith(TEMPLATES_KEY, [])
  })

  it('removes a template and says when there was none with that id', async () => {
    getConfigValue.mockResolvedValue([STORED])

    expect(await removeFlowTemplate('a1b2c3d4')).toBe(true)
    expect(await removeFlowTemplate('ffffffff')).toBe(false)
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith(TEMPLATES_KEY, [])
  })

  it('keeps out the picks and the people that belong to whoever shared the flow', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', values: { view: { id: '360001', title: 'Urgent' }, mode: 'ticket' } },
        { id: 'b', type: 'bot', values: { bot: { id: '7', title: 'Legal bot' }, prompt: 'Check it' } },
        { id: 'c', type: 'guard', values: { guard: { id: 'pii', title: 'PII' }, text: '@b.answer' } },
        { id: 'd', type: 'shortcut_story', values: { how: 'file', team: { id: 'uuid', title: 'Ops' }, text: 'x' } },
        { id: 'e', type: 'approval', values: { who: 'lead@example.com', text: 'Send it?' } },
        { id: 'f', type: 'slack_message', values: { channel: 'support', text: 'Done' } },
        { id: 'g', type: 'schedule', values: { repeats: 'weekdays', at: '09:00', timezone: 'Europe/Madrid' } },
      ],
      lines: [{ from: 'a', port: 'out', to: 'b', max: null }],
    }

    getConfigValue.mockResolvedValue([{ ...STORED, graph }])

    const added = await addFlowTemplate({ name: 'Ops digest', about: 'Sums up the day.', graph })
    const [listed] = await listFlowTemplates()

    expect(added.graph.blocks.map(block => block.values)).toEqual([
      { view: null, mode: 'ticket' },
      { bot: null, prompt: 'Check it' },
      { guard: null, text: '@b.answer' },
      { how: 'file', team: null, text: 'x' },
      { who: '', text: 'Send it?' },
      { channel: 'support', text: 'Done' },
      { repeats: 'weekdays', at: '09:00', timezone: '' },
    ])
    expect(added.graph.lines).toEqual(graph.lines)
    expect(listed.graph).toEqual(added.graph)
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue.mock.calls[0][1][1].graph).toEqual(added.graph)
  })
})
