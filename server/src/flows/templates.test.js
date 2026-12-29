import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/app-config.js', () => ({ getConfigValue: vi.fn(), setConfigValue: vi.fn() }))

const { getConfigValue, setConfigValue } = await import('../db/app-config.js')
const { addFlowTemplate, listFlowTemplates, removeFlowTemplate } = await import('./templates.js')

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
    expect(getConfigValue).toHaveBeenCalledWith('flow_templates')
  })

  it('adds a template with a new id after the ones already shared', async () => {
    getConfigValue.mockResolvedValue([STORED])

    const added = await addFlowTemplate({ name: 'Ops digest', about: 'Sums up the day.', graph: GRAPH })

    expect(added).toEqual({
      id: expect.stringMatching(/^[a-f0-9]{8}$/),
      name: 'Ops digest',
      about: 'Sums up the day.',
      graph: GRAPH,
    })
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('flow_templates', [STORED, added])
  })

  it('removes a template and says when there was none with that id', async () => {
    getConfigValue.mockResolvedValue([STORED])

    expect(await removeFlowTemplate('a1b2c3d4')).toBe(true)
    expect(await removeFlowTemplate('ffffffff')).toBe(false)
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('flow_templates', [])
  })
})
