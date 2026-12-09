import { describe, it, expect, vi, beforeEach } from 'vitest'

const listUsableGuards = vi.fn()
vi.mock('../guards/registry.js', async importOriginal => ({ ...(await importOriginal()), listUsableGuards }))

const buildGuardTools = vi.fn()
vi.mock('../agent/guard-tools.js', () => ({ buildGuardTools }))

const getFileText = vi.fn()
vi.mock('../github/client.js', () => ({ getFileText }))

const checkContent = vi.fn()
vi.mock('../guards/check.js', () => ({ checkContent }))

const { buildReviewGuards, decideAutoApprove } = await import('./auto-approve.js')

const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
const GITHUB_GUARD = { id: 'github', name: 'GitHub Review PR' }
const MCP_GUARD = { id: 'guard-0a1b2c3d', name: 'MCP Guards' }
const GUARDS = [GITHUB_GUARD, MCP_GUARD]
const ASK_GUARD = { name: 'ask_guard' }
const ATTACHED = {
  pullRequest: { repository: 'acme/web', number: 12, title: 'Fix totals', description: 'Desc' },
  diff: '--- src/payments/fees.js\n+fee',
}
const MCP_LINE =
  '2. **Use the guards: "MCP Guards".** The review shows their result in its Guards block. If it has none, the guards did not run.'
const CONTEXT = {
  pullRequest: { repoFullName: 'acme/web', prNumber: 12, title: 'Fix totals', body: 'Desc', baseRef: 'main' },
  files: [
    { filename: 'src/payments/fees.js', patch: '+fee' },
    { filename: 'package-lock.json', patch: '+x', generated: true },
    { filename: 'logo.png' },
  ],
}

function row(question, { flagged = false, unsure = false } = {}) {
  return { questionId: question, question, answer: 'No', confidence: 0.9, flagged, unsure }
}

function guardCheck(guard, rows = [row('Is it risky?')]) {
  return { guard, status: 'checked', reason: null, warnings: 0, review: { setVersion: 9, minConfidence: 0.75, rows } }
}

function notFound() {
  return Object.assign(new Error('Not Found'), { status: 404 })
}

function reviewMd(...lines) {
  return ['# Review rules', '', '1. Keep PRs under 1000 changed lines.', ...lines].join('\n')
}

function requestedNames() {
  return checkContent.mock.calls.map(([guard]) => guard.name)
}

beforeEach(() => {
  vi.clearAllMocks()
  listUsableGuards.mockResolvedValue(GUARDS)
  buildGuardTools.mockReturnValue([ASK_GUARD])
  getFileText.mockRejectedValue(notFound())
  checkContent.mockImplementation(async guard => guardCheck(guard.name))
})

describe('buildReviewGuards', () => {
  it('gives the review ask_guard with the pull request and its diff attached, and collects what the guards answer', async () => {
    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(guards.tools).toEqual([ASK_GUARD])
    const [{ guards: offered, review }] = buildGuardTools.mock.calls[0]
    expect(offered).toEqual(GUARDS)
    expect(review.attach).toEqual(ATTACHED)

    review.onChecked(guardCheck('GitHub Review PR'))
    expect(guards.checks).toEqual([guardCheck('GitHub Review PR')])
    expect(checkContent).not.toHaveBeenCalled()
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it.each([
    ['one name', 'Use the guards: "GitHub Review PR"', ['GitHub Review PR']],
    ['several names', 'Use the guards: "GitHub Review PR", "MCP Guards"', ['GitHub Review PR', 'MCP Guards']],
    ['the bold list item of reveni-mcps', MCP_LINE, ['MCP Guards']],
    ['typographic quotes', '- _Use the guards:_ “GitHub Review PR”, “MCP Guards”.', ['GitHub Review PR', 'MCP Guards']],
  ])('passes the PR through the guards its REVIEW.md names with %s', async (_, line, names) => {
    const content = reviewMd(line)
    getFileText.mockResolvedValue(content)

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(requestedNames()).toEqual(names)
    expect(checkContent).toHaveBeenCalledWith(expect.objectContaining({ name: names[0] }), {
      request: line,
      content,
      attach: ATTACHED,
    })
    expect(guards.checks).toEqual(names.map(name => guardCheck(name)))
  })

  it.each([
    ['no such line', reviewMd('2. Ask for the Legal guards when the PR touches refunds.')],
    ['names without quotes', reviewMd('2. Use the guards: MCP Guards.')],
    ['another wording', reviewMd('2. Use guards "MCP Guards".')],
  ])('runs no guard and offers every guard to ask_guard when the REVIEW.md has %s', async (_, content) => {
    getFileText.mockResolvedValue(content)

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(checkContent).not.toHaveBeenCalled()
    expect(guards).toEqual({ tools: [ASK_GUARD], checks: [] })
    expect(buildGuardTools.mock.calls[0][0].guards).toEqual(GUARDS)
  })

  it('reads the line from the REVIEW.md of the base branch, so a PR cannot drop its own guards', async () => {
    const baseReviewMd = reviewMd(MCP_LINE)
    getFileText.mockImplementation(async (_repo, _path, ref) => (ref === 'main' ? baseReviewMd : reviewMd()))

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(getFileText).toHaveBeenCalledTimes(1)
    expect(getFileText).toHaveBeenCalledWith('acme/web', 'REVIEW.md', 'main')
    expect(requestedNames()).toEqual(['MCP Guards'])
    expect(guards.checks).toEqual([guardCheck('MCP Guards')])
  })

  it('runs no guard and warns when the REVIEW.md of the base branch cannot be read', async () => {
    getFileText.mockRejectedValue(Object.assign(new Error('Bad credentials'), { status: 401 }))

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(checkContent).not.toHaveBeenCalled()
    expect(guards.checks).toEqual([])
    expect(logger.warn).toHaveBeenCalledWith('[review] Could not read the REVIEW.md of acme/web@main (Bad credentials)')
  })

  it('shows a name no usable guard has as a guard that could not run, so the guards cannot approve the PR', async () => {
    getFileText.mockResolvedValue(reviewMd('Use the guards: "MCP Guards", "Payments"'))

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(requestedNames()).toEqual(['MCP Guards'])
    expect(guards.checks).toEqual([
      guardCheck('MCP Guards'),
      {
        guard: 'Payments',
        reason: 'there is no guard with this name ready to use: it needs questions and the Jev API key',
        review: null,
      },
    ])
    expect(decideAutoApprove({ todayEvent: 'COMMENT', lowRisk: true, guardChecks: guards.checks })).toMatchObject({
      event: 'COMMENT',
      autoApprove: {
        approve: false,
        checks: [
          { guard: 'MCP Guards', answered: true },
          { guard: 'Payments', answered: false, reason: expect.stringContaining('no guard with this name') },
        ],
      },
    })
  })

  it('does not offer ask_guard a guard it already passed the PR through, so it never runs twice', async () => {
    getFileText.mockResolvedValue(reviewMd('Use the guards: "mcp guards"'))

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(checkContent).toHaveBeenCalledTimes(1)
    expect(buildGuardTools).toHaveBeenCalledTimes(1)
    expect(buildGuardTools.mock.calls[0][0].guards).toEqual([GITHUB_GUARD])
    expect(guards.tools).toEqual([ASK_GUARD])
  })

  it('runs a guard named twice with a different case only once', async () => {
    getFileText.mockResolvedValue(reviewMd('Use the guards: "MCP Guards", "mcp guards"'))

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(checkContent).toHaveBeenCalledTimes(1)
    expect(guards.checks).toEqual([guardCheck('MCP Guards')])
  })

  it('gives no ask_guard when it already passed the PR through every guard', async () => {
    getFileText.mockResolvedValue(reviewMd('Use the guards: "MCP Guards", "GitHub Review PR"'))

    const guards = await buildReviewGuards(CONTEXT, { logger })

    expect(buildGuardTools).not.toHaveBeenCalled()
    expect(guards).toEqual({ tools: [], checks: [guardCheck('MCP Guards'), guardCheck('GitHub Review PR')] })
  })

  it('gives no tool when no guard can run, or the guards cannot be read', async () => {
    listUsableGuards.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('db down'))

    expect(await buildReviewGuards(CONTEXT, { logger })).toEqual({ tools: [], checks: [] })
    expect(await buildReviewGuards(CONTEXT, { logger })).toEqual({ tools: [], checks: [] })
    expect(buildGuardTools).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledTimes(1)
  })
})

describe('decideAutoApprove', () => {
  it('keeps today’s event when the review passed no guard', () => {
    expect(decideAutoApprove({ todayEvent: 'APPROVE', lowRisk: true, guardChecks: [] })).toEqual({
      event: 'APPROVE',
      autoApprove: null,
    })
  })

  it('approves a low-risk PR the overview only commented on when every guard answered with no warning', () => {
    const result = decideAutoApprove({
      todayEvent: 'COMMENT',
      lowRisk: true,
      guardChecks: [guardCheck('GitHub Review PR'), guardCheck('Payments')],
    })

    expect(result.event).toBe('APPROVE')
    expect(result.autoApprove).toEqual({
      approve: true,
      lowRisk: true,
      checks: [
        {
          guard: 'GitHub Review PR',
          answered: true,
          reason: null,
          setVersion: 9,
          minConfidence: 0.75,
          rows: [row('Is it risky?')],
        },
        expect.objectContaining({ guard: 'Payments', answered: true }),
      ],
    })
  })

  it('does not approve a PR that is not low risk, even when no guard warns', () => {
    const result = decideAutoApprove({ todayEvent: 'COMMENT', lowRisk: false, guardChecks: [guardCheck('Payments')] })

    expect(result).toEqual({
      event: 'COMMENT',
      autoApprove: { approve: false, lowRisk: false, checks: [expect.objectContaining({ guard: 'Payments' })] },
    })
  })

  it('does not approve when a guard warns or is not sure, even a trivial PR', () => {
    const result = decideAutoApprove({
      todayEvent: 'APPROVE',
      lowRisk: true,
      guardChecks: [guardCheck('GitHub Review PR'), guardCheck('Payments', [row('Big?', { unsure: true })])],
    })

    expect(result).toMatchObject({ event: 'COMMENT', autoApprove: { approve: false } })
  })

  it('leaves the decision to the usual rule when a guard could not run', () => {
    const failed = { guard: 'Legal', status: 'not_checked', reason: 'the review could not run', review: null }

    const notTrivial = decideAutoApprove({
      todayEvent: 'COMMENT',
      lowRisk: true,
      guardChecks: [guardCheck('Payments'), failed],
    })
    const trivial = decideAutoApprove({ todayEvent: 'APPROVE', lowRisk: true, guardChecks: [failed] })
    const withWarning = decideAutoApprove({
      todayEvent: 'APPROVE',
      lowRisk: true,
      guardChecks: [failed, guardCheck('Payments', [row('Refund?', { flagged: true })])],
    })

    expect(notTrivial).toMatchObject({ event: 'COMMENT', autoApprove: { approve: false } })
    expect(trivial.event).toBe('APPROVE')
    expect(trivial.autoApprove).toEqual({
      approve: true,
      lowRisk: true,
      checks: [
        {
          guard: 'Legal',
          answered: false,
          reason: 'the review could not run',
          setVersion: null,
          minConfidence: null,
          rows: [],
        },
      ],
    })
    expect(withWarning).toMatchObject({ event: 'COMMENT', autoApprove: { approve: false } })
  })
})
