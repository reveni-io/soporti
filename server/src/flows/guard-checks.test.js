import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  FLOW_AGENT_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
  LEGAL_CASE_CHECKED,
  LEGAL_CASE_NOT_CHECKED,
} from '../constants.js'

vi.mock('../guards/check.js', () => ({ checkContent: vi.fn() }))
vi.mock('../guards/registry.js', () => ({ listUsableGuards: vi.fn() }))

const { checkContent } = await import('../guards/check.js')
const { listUsableGuards } = await import('../guards/registry.js')
const { checkWithGuard, summarizeGuardChecks } = await import('./guard-checks.js')

describe('checkWithGuard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listUsableGuards.mockResolvedValue([{ id: 'legal', name: 'Legal', questions: 3 }])
  })

  it('passes text the guard has no warnings about, checked against what the customer wrote', async () => {
    const block = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      values: { guard: { id: 'legal', title: 'Legal' }, text: '@draft.reply' },
    }
    const run = {
      trigger: { body: 'Delete my data.' },
      fill: text => text.replace('@draft.reply', 'We delete it in 30 days.'),
    }
    const legal = { id: 'legal', name: 'Legal', questions: 3 }

    checkContent.mockResolvedValue({
      guard: 'Legal',
      status: LEGAL_CASE_CHECKED,
      reason: null,
      warnings: 0,
      review: { rows: [{ question: 'Legal basis?', answer: FLOW_YES_PORT, flagged: false }] },
    })

    const result = await checkWithGuard(block, run)

    expect(result).toEqual({ values: { warnings: '' }, port: FLOW_PASS_PORT, got: 'We delete it in 30 days.' })
    expect(checkContent).toHaveBeenCalledTimes(1)
    expect(checkContent).toHaveBeenCalledWith(legal, {
      request: 'Delete my data.',
      content: 'We delete it in 30 days.',
    })
  })

  it('warns with what the guard flagged or was not sure about', async () => {
    const block = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      values: { guard: { id: 'legal', title: 'Legal' }, text: '@draft.reply' },
    }
    const run = {
      trigger: {},
      fill: text => text.replace('@draft.reply', 'We delete it in 30 days.'),
    }

    checkContent.mockResolvedValue({
      guard: 'Legal',
      status: LEGAL_CASE_CHECKED,
      reason: null,
      warnings: 1,
      review: {
        rows: [
          { question: 'Gives the legal basis?', answer: FLOW_NO_PORT, flagged: true },
          { question: 'Promises a date?', answer: null, unsure: true },
          { question: 'Polite?', answer: FLOW_YES_PORT },
        ],
      },
    })

    const result = await checkWithGuard(block, run)

    expect(result.port).toBe(FLOW_WARN_PORT)
    expect(result.values.warnings).toBe('Gives the legal basis?: no\nPromises a date?: no answer')
    expect(checkContent).toHaveBeenCalledTimes(1)
    expect(checkContent.mock.calls[0][1]).toEqual({
      request: 'Check this text before it goes out.',
      content: 'We delete it in 30 days.',
    })
  })

  it('fails instead of warning when the guard could not check it, and when the guard is gone', async () => {
    const block = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      values: { guard: { id: 'legal', title: 'Legal' }, text: '@draft.reply' },
    }
    const run = {
      trigger: { body: 'Delete my data.' },
      fill: text => text.replace('@draft.reply', 'We delete it in 30 days.'),
    }

    checkContent.mockResolvedValue({
      guard: 'Legal',
      status: LEGAL_CASE_NOT_CHECKED,
      reason: 'the review could not run',
      warnings: 0,
      review: null,
    })

    await expect(checkWithGuard(block, run)).rejects.toThrow(
      'The Legal guard could not check the text: the review could not run.'
    )

    listUsableGuards.mockResolvedValue([])

    await expect(checkWithGuard(block, run)).rejects.toThrow('The Legal guard cannot check anything')
  })
})

describe('summarizeGuardChecks', () => {
  it('says whether the last guard passed, on which try, and what it warned about before', () => {
    const graph = {
      blocks: [
        { id: 'g', type: FLOW_GUARD_BLOCK, values: { guard: { title: 'Legal' } } },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }
    const steps = [
      { blockId: 'g', port: FLOW_WARN_PORT, values: { warnings: 'No legal basis' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: {} },
      { blockId: 'g', port: FLOW_WARN_PORT, values: { warnings: 'Still no legal basis' } },
    ]

    expect(summarizeGuardChecks(graph, steps)).toEqual({
      name: 'Legal',
      passed: false,
      tries: 2,
      warnings: 'Still no legal basis',
    })
    expect(summarizeGuardChecks(graph, [{ blockId: 'g', port: FLOW_PASS_PORT, values: { warnings: '' } }])).toEqual({
      name: 'Legal',
      passed: true,
      tries: 1,
      warnings: '',
    })
  })

  it('returns null when no guard checked anything in the run', () => {
    const graph = {
      blocks: [
        { id: 'g', type: FLOW_GUARD_BLOCK, values: { guard: { title: 'Legal' } } },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }

    expect(summarizeGuardChecks(graph, [{ blockId: 'b', port: FLOW_OUT_PORT, values: {} }])).toBeNull()
    expect(summarizeGuardChecks(graph, null)).toBeNull()
  })
})
