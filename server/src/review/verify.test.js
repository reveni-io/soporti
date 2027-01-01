import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockRunReviewAgent = vi.fn()
const mockBuildDiffTools = vi.fn()

vi.mock('./agent.js', () => ({
  buildDiffTools: (...args) => mockBuildDiffTools(...args),
  runReviewAgent: (...args) => mockRunReviewAgent(...args),
}))

const mockConfig = { review: { maxTurns: 50 } }
vi.mock('../config.js', () => ({ default: mockConfig }))

const { verifyFindings } = await import('./verify.js')

const FILES = [{ filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: '@@ -1 +1 @@' }]
const SHARED_CONTEXT = { text: '# Pull Request #7 — Fix totals', inlinedPaths: ['src/checkout.js'] }
const ENTRY_HEADING_RE = /^### (F\d+) — .*\n\n- Path: .*\n- Lines: .*\n- Severity: (\w+)/gm
const FOCUS_RE = /\((.+)\)$/
const ANGLE_RE = /\n## Your angle: (.+)\n/

function trigger() {
  return { repoFullName: 'acme-io/app', prNumber: 7, title: 'Fix totals', headSha: 'deadbeef' }
}

function finding(overrides = {}) {
  return {
    path: 'src/checkout.js',
    startLine: null,
    line: 11,
    severity: 'major',
    category: 'bug',
    title: 'sumItems throws on an empty cart.',
    body: 'sumItems may throw on an empty cart',
    suggestion: null,
    fixPrompt: 'Return 0 from sumItems for an empty cart.',
    lens: 'correctness',
    ...overrides,
  }
}

function verdict(id, overrides = {}) {
  return {
    id,
    verdict: 'confirmed',
    severity: 'major',
    checked: true,
    duplicateOf: null,
    suggestionValid: true,
    evidence: `${id} is real: src/checkout.js:11 has no guard.`,
    ...overrides,
  }
}

function toolkit() {
  return {
    repoTools: [{ name: 'get_file_contents', invoke: vi.fn() }],
    dataTools: [{ name: 'query_database', invoke: vi.fn(async () => '[{"count":3}]') }],
    overviewTools: [{ name: 'suggest_reviewer', invoke: vi.fn(async () => 'Suggested @ana.') }],
  }
}

function verifierAnswer(verdicts) {
  return { output: { overview: null, findings: [], note: '', verdicts }, wrappedUp: false }
}

function scope(overrides = {}) {
  return {
    trigger: trigger(),
    files: FILES,
    sharedContext: SHARED_CONTEXT,
    changes: null,
    rootPath: '/tmp/wt-pr-7',
    diffBaseSha: 'merge000',
    toolkit: toolkit(),
    logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  }
}

function entriesOf(task) {
  const matches = [...task.matchAll(ENTRY_HEADING_RE)]

  return matches.map(([, id, severity]) => ({ id, severity }))
}

function idsOf(task) {
  return entriesOf(task).map(({ id }) => id)
}

function focusOf({ name }) {
  return name.match(FOCUS_RE)[1]
}

function clustersVerified() {
  return mockRunReviewAgent.mock.calls
    .filter(([options]) => focusOf(options) === 'call-path')
    .map(([options]) => idsOf(options.task))
}

function confirmEverything() {
  mockRunReviewAgent.mockImplementation(async ({ task }) => {
    return verifierAnswer(entriesOf(task).map(({ id, severity }) => verdict(id, { severity })))
  })
}

function respondWith(verdicts) {
  mockRunReviewAgent.mockImplementation(async ({ task }) => {
    return verifierAnswer(idsOf(task).flatMap(id => verdicts[id] ?? []))
  })
}

function voteWith(votes) {
  mockRunReviewAgent.mockImplementation(async options => {
    const verdicts = votes[focusOf(options)]
    if (verdicts instanceof Error) throw verdicts

    return verifierAnswer(idsOf(options.task).flatMap(id => verdicts[id] ?? []))
  })
}

function stats(overrides = {}) {
  return {
    proposed: 0,
    confirmed: 0,
    raised: 0,
    downgraded: 0,
    dropped: 0,
    unverified: 0,
    skipped: 0,
    unanimous: 0,
    split: 0,
    ...overrides,
  }
}

function runUntilAborted({ signal, onAnswerStart }) {
  onAnswerStart()
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  })
}

describe('verifyFindings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockConfig.review.maxTurns = 50
    mockBuildDiffTools.mockReturnValue({ tools: [{ name: 'get_file_diff' }], reviewedPaths: new Set() })
    confirmEverything()
  })

  it('has three verifiers vote on every critical, major and minor finding and passes the nits through unverified', async () => {
    const nit = finding({ severity: 'nit', line: 40 })
    const candidates = [finding({ severity: 'critical', line: 3 }), finding({ severity: 'minor', line: 20 }), nit]

    const { findings, stats: counts } = await verifyFindings(candidates, scope())

    expect(mockRunReviewAgent).toHaveBeenCalledTimes(6)
    expect(clustersVerified()).toEqual([['F1'], ['F2']])
    expect(findings).toEqual([
      { ...candidates[0], evidence: 'F1 is real: src/checkout.js:11 has no guard.' },
      { ...candidates[1], evidence: 'F2 is real: src/checkout.js:11 has no guard.' },
      nit,
    ])
    expect(counts).toEqual(stats({ proposed: 2, confirmed: 2, unanimous: 2 }))
  })

  it('skips the verifiers when every finding is a nit', async () => {
    const { findings, stats: counts } = await verifyFindings([finding({ severity: 'nit' })], scope())

    expect(mockRunReviewAgent).not.toHaveBeenCalled()
    expect(findings).toEqual([finding({ severity: 'nit' })])
    expect(counts).toEqual(stats())
  })

  it('clusters the findings of one file whose lines are within 3 of each other, transitively', async () => {
    await verifyFindings(
      [
        finding({ line: 16, severity: 'minor' }),
        finding({ line: 10 }),
        finding({ path: 'src/cart.js', line: 11 }),
        finding({ line: 30 }),
        finding({ line: 13 }),
      ],
      scope()
    )

    expect(clustersVerified()).toEqual([['F2', 'F5', 'F1'], ['F4'], ['F3']])
  })

  it('clusters a multi-line finding by its whole range', async () => {
    await verifyFindings([finding({ startLine: 5, line: 20 }), finding({ line: 23 }), finding({ line: 27 })], scope())

    expect(clustersVerified()).toEqual([['F1', 'F2'], ['F3']])
  })

  it('groups the findings outside the diff of one file in a cluster of their own', async () => {
    await verifyFindings(
      [finding({ line: null }), finding({ line: 11 }), finding({ line: null }), finding({ path: 'b.js', line: null })],
      scope()
    )

    expect(clustersVerified()).toEqual([['F1', 'F3'], ['F2'], ['F4']])
  })

  it('drops refuted and pre-existing findings and logs why without their body', async () => {
    respondWith({
      F1: verdict('F1', {
        verdict: 'refuted',
        evidence: 'cart.js:20 guards it with ghp_abcdefghijklmnopqrstuvwxyz0123',
      }),
      F2: verdict('F2', { verdict: 'pre_existing', severity: 'minor', evidence: 'Unchanged since 2023.' }),
      F3: verdict('F3'),
    })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings(
      [finding(), finding({ line: 40, severity: 'minor' }), finding({ path: 'src/cart.js' })],
      options
    )

    expect(findings).toEqual([
      { ...finding({ path: 'src/cart.js' }), evidence: 'F3 is real: src/checkout.js:11 has no guard.' },
    ])
    expect(counts).toEqual(stats({ proposed: 3, confirmed: 1, dropped: 2, unanimous: 3 }))
    expect(options.logger.log.mock.calls.map(([message]) => message)).toEqual([
      '[review] Dropped the major finding at src/checkout.js:11: refuted by 3 of 3 verifiers (cart.js:20 guards it with [redacted])',
      '[review] Dropped the minor finding at src/checkout.js:40: pre_existing by 3 of 3 verifiers (Unchanged since 2023.)',
    ])
    expect(options.logger.log.mock.calls.flat().join('\n')).not.toContain('sumItems')
  })

  it('posts a finding two of three verifiers confirm, with the evidence of one that confirmed', async () => {
    voteWith({
      'call-path': { F1: verdict('F1', { evidence: 'routes/cart.js:8 → checkout.js:11 never checks it.' }) },
      reproduction: { F1: verdict('F1', { verdict: 'refuted', evidence: 'No input reaches it.' }) },
      refutation: { F1: verdict('F1', { evidence: 'No guard upstream.' }) },
    })

    const { findings, stats: counts } = await verifyFindings([finding()], scope())

    expect(findings).toEqual([{ ...finding(), evidence: 'routes/cart.js:8 → checkout.js:11 never checks it.' }])
    expect(counts).toEqual(stats({ proposed: 1, confirmed: 1, split: 1 }))
  })

  it('drops a finding two of three verifiers refute or call pre-existing', async () => {
    voteWith({
      'call-path': { F1: verdict('F1') },
      reproduction: { F1: verdict('F1', { verdict: 'pre_existing', evidence: 'Unchanged since 2023.' }) },
      refutation: { F1: verdict('F1', { verdict: 'refuted', evidence: 'The backend always sends total.' }) },
    })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings([finding()], options)

    expect(findings).toEqual([])
    expect(counts).toEqual(stats({ proposed: 1, dropped: 1, split: 1 }))
    expect(options.logger.log).toHaveBeenCalledTimes(1)
    expect(options.logger.log).toHaveBeenCalledWith(
      '[review] Dropped the major finding at src/checkout.js:11: pre_existing by 2 of 3 verifiers (Unchanged since 2023.)'
    )
  })

  it('does not count a confirmation whose premise the verifier could not check', async () => {
    voteWith({
      'call-path': { F1: verdict('F1'), F2: verdict('F2') },
      reproduction: {
        F1: verdict('F1', { checked: false }),
        F2: verdict('F2', { verdict: 'downgraded', severity: 'minor', checked: false }),
      },
      refutation: { F1: verdict('F1', { verdict: 'refuted' }), F2: verdict('F2') },
    })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings([finding(), finding({ line: 12 })], options)

    expect(findings).toEqual([{ ...finding({ line: 12 }), evidence: 'F2 is real: src/checkout.js:11 has no guard.' }])
    expect(counts).toEqual(stats({ proposed: 2, confirmed: 1, dropped: 1, split: 2 }))
    expect(options.logger.log).toHaveBeenCalledWith(
      '[review] Dropped the major finding at src/checkout.js:11: no majority backs it (confirmed, confirmed unchecked, refuted)'
    )
  })

  it('drops a finding that no verifier could check', async () => {
    respondWith({ F1: verdict('F1', { checked: false }) })

    const { findings, stats: counts } = await verifyFindings([finding({ severity: 'critical' })], scope())

    expect(findings).toEqual([])
    expect(counts).toEqual(stats({ proposed: 1, dropped: 1, unanimous: 1 }))
  })

  it('posts the median of the severities the confirming verifiers voted, raising it above the finder when they agree', async () => {
    voteWith({
      'call-path': {
        F1: verdict('F1', { verdict: 'downgraded', severity: 'minor', evidence: 'Only on a dead path.' }),
        F2: verdict('F2', { severity: 'critical', evidence: 'checkout.js:40 reads the whole upload into memory.' }),
        F3: verdict('F3', { severity: 'critical' }),
        F4: verdict('F4', { severity: 'critical' }),
      },
      reproduction: {
        F1: verdict('F1', { verdict: 'downgraded', severity: 'minor' }),
        F2: verdict('F2', { severity: 'critical' }),
        F3: verdict('F3', { severity: 'major' }),
        F4: verdict('F4', { verdict: 'refuted', severity: 'critical' }),
      },
      refutation: {
        F1: verdict('F1', { severity: 'critical' }),
        F2: verdict('F2', { severity: 'major' }),
        F3: verdict('F3', { severity: 'minor' }),
        F4: verdict('F4', { severity: 'minor' }),
      },
    })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings(
      [
        finding({ severity: 'critical' }),
        finding({ line: 40 }),
        finding({ line: 80, severity: 'minor' }),
        finding({ line: 120, severity: 'minor' }),
      ],
      options
    )

    expect(findings.map(({ line, severity }) => [line, severity])).toEqual([
      [11, 'minor'],
      [40, 'critical'],
      [80, 'major'],
      [120, 'minor'],
    ])
    expect(findings[1].evidence).toBe('checkout.js:40 reads the whole upload into memory.')
    expect(counts).toEqual(stats({ proposed: 4, confirmed: 1, raised: 2, downgraded: 1, unanimous: 3, split: 1 }))
    expect(options.logger.log.mock.calls.map(([message]) => message)).toEqual([
      '[review] Downgraded the critical finding at src/checkout.js:11 to minor by 3 of 3 verifiers (Only on a dead path.)',
      '[review] Raised the major finding at src/checkout.js:40 to critical by 3 of 3 verifiers (checkout.js:40 reads the whole upload into memory.)',
      '[review] Raised the minor finding at src/checkout.js:80 to major by 3 of 3 verifiers (F3 is real: src/checkout.js:11 has no guard.)',
    ])
  })

  it('tells the progress how many checks it will run and counts each one done, the failed ones too', async () => {
    voteWith({
      'call-path': new Error('model unavailable'),
      reproduction: { F1: verdict('F1'), F2: verdict('F2') },
      refutation: { F1: verdict('F1'), F2: verdict('F2') },
    })
    const counted = { total: null, done: 0 }
    const progress = {
      planChecks: vi.fn(total => {
        counted.total = total
      }),
      checkDone: vi.fn(() => {
        counted.done += 1
      }),
      addUsage: vi.fn(),
    }

    await verifyFindings([finding(), finding({ line: 40 })], scope({ progress }))

    expect(counted).toEqual({ total: 6, done: 6 })
    expect(progress.planChecks).toHaveBeenCalledTimes(1)
  })

  it('hands the model and the tokens every verifier reports to the progress', async () => {
    const reported = {
      modelId: 'claude-haiku-5-5',
      usage: { requests: 1, inputTokens: 900, outputTokens: 40, cachedInputTokens: 700, cacheWriteTokens: 0 },
    }
    const progress = { planChecks: vi.fn(), checkDone: vi.fn(), addUsage: vi.fn() }

    mockRunReviewAgent.mockImplementation(async ({ task, onUsage }) => {
      onUsage(reported)

      return verifierAnswer(entriesOf(task).map(({ id, severity }) => verdict(id, { severity })))
    })

    await verifyFindings([finding()], scope({ progress }))

    expect(progress.addUsage).toHaveBeenCalledTimes(3)
    expect(progress.addUsage.mock.calls).toEqual(Array(3).fill([reported]))
  })

  it('lets the verifiers that answered decide when one of them fails', async () => {
    voteWith({
      'call-path': new Error('model unavailable'),
      reproduction: { F1: verdict('F1'), F2: verdict('F2') },
      refutation: { F1: verdict('F1'), F2: verdict('F2', { verdict: 'refuted' }) },
    })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings([finding(), finding({ line: 12 })], options)

    expect(findings).toEqual([{ ...finding(), evidence: 'F1 is real: src/checkout.js:11 has no guard.' }])
    expect(counts).toEqual(stats({ proposed: 2, confirmed: 1, dropped: 1, unanimous: 1, split: 1 }))
    expect(options.logger.warn).toHaveBeenCalledTimes(1)
    expect(options.logger.warn).toHaveBeenCalledWith(
      '[review] The call-path verifier could not verify the major finding at src/checkout.js:11, the major finding at src/checkout.js:12 (model unavailable)'
    )
  })

  it('posts one finding when two finders reported the same problem, with the higher severity', async () => {
    respondWith({
      F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F2', severity: 'major', evidence: 'Same as F2.' }),
      F2: verdict('F2', { severity: 'minor', evidence: 'cart.js:4 trusts the client total.' }),
    })
    const correctness = finding({ severity: 'major', title: 'Total is not recomputed.' })
    const security = finding({ line: 12, severity: 'minor', category: 'security', lens: 'security' })

    const { findings, stats: counts } = await verifyFindings([correctness, security], scope())

    expect(clustersVerified()).toEqual([['F1', 'F2']])
    expect(findings).toEqual([{ ...security, severity: 'major', evidence: 'cart.js:4 trusts the client total.' }])
    expect(counts).toEqual(stats({ proposed: 2, raised: 1, dropped: 1, unanimous: 2 }))
  })

  it('decides a duplicate by majority', async () => {
    voteWith({
      'call-path': {
        F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F2' }),
        F2: verdict('F2'),
        F3: verdict('F3', { verdict: 'duplicate', duplicateOf: 'F2' }),
      },
      reproduction: {
        F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F2' }),
        F2: verdict('F2'),
        F3: verdict('F3'),
      },
      refutation: { F1: verdict('F1'), F2: verdict('F2'), F3: verdict('F3') },
    })

    const { findings, stats: counts } = await verifyFindings(
      [finding({ title: 'First.' }), finding({ title: 'Second.' }), finding({ line: 12, title: 'Third.' })],
      scope()
    )

    expect(findings.map(({ title }) => title)).toEqual(['Second.', 'Third.'])
    expect(counts).toEqual(stats({ proposed: 3, confirmed: 2, dropped: 1, unanimous: 1, split: 2 }))
  })

  it('posts a duplicate on its own when the finding it duplicates has no majority', async () => {
    voteWith({
      'call-path': {
        F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F2', evidence: 'Same null total as F2.' }),
        F2: verdict('F2'),
      },
      reproduction: {
        F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F2', evidence: 'Same null total as F2.' }),
        F2: verdict('F2', { verdict: 'refuted' }),
      },
      refutation: { F1: verdict('F1'), F2: verdict('F2', { checked: false }) },
    })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings(
      [finding({ title: 'Duplicate.' }), finding({ line: 12, title: 'Target.' })],
      options
    )

    expect(findings).toEqual([{ ...finding({ title: 'Duplicate.' }), evidence: 'Same null total as F2.' }])
    expect(counts).toEqual(stats({ proposed: 2, confirmed: 1, dropped: 1, split: 2 }))
    expect(options.logger.log).toHaveBeenCalledWith(
      '[review] Dropped the major finding at src/checkout.js:12: no majority backs it (confirmed, refuted, confirmed unchecked)'
    )
  })

  it('never lets a duplicate raise the kept finding above what the duplicate deserves', async () => {
    respondWith({
      F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F2', severity: 'minor' }),
      F2: verdict('F2', { severity: 'minor' }),
    })

    const { findings } = await verifyFindings(
      [finding({ severity: 'critical' }), finding({ severity: 'minor' })],
      scope()
    )

    expect(findings.map(({ severity }) => severity)).toEqual(['minor'])
  })

  it('follows a chain of duplicates and drops a duplicate of a refuted finding', async () => {
    respondWith({
      F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F2' }),
      F2: verdict('F2', { verdict: 'duplicate', duplicateOf: 'F3' }),
      F3: verdict('F3'),
      F4: verdict('F4', { verdict: 'duplicate', duplicateOf: 'F5' }),
      F5: verdict('F5', { verdict: 'refuted' }),
    })

    const { findings, stats: counts } = await verifyFindings(
      [finding(), finding(), finding({ title: 'Kept.' }), finding({ line: 50 }), finding({ line: 50 })],
      scope()
    )

    expect(findings.map(({ title }) => title)).toEqual(['Kept.'])
    expect(counts).toEqual(stats({ proposed: 5, confirmed: 1, dropped: 4, unanimous: 5 }))
  })

  it('keeps a duplicate whose target is not in the cluster or loops back to it', async () => {
    respondWith({
      F1: verdict('F1', { verdict: 'duplicate', duplicateOf: 'F9' }),
      F2: verdict('F2', { verdict: 'duplicate', duplicateOf: 'F3' }),
      F3: verdict('F3', { verdict: 'duplicate', duplicateOf: 'F2' }),
    })

    const { findings } = await verifyFindings([finding(), finding(), finding()], scope())

    expect(findings).toHaveLength(3)
  })

  it('keeps a suggestion only when most of the confirming verifiers find it valid as-is', async () => {
    voteWith({
      'call-path': { F1: verdict('F1', { suggestionValid: false }), F2: verdict('F2'), F3: verdict('F3') },
      reproduction: { F1: verdict('F1', { suggestionValid: false }), F2: verdict('F2'), F3: verdict('F3') },
      refutation: {
        F1: verdict('F1'),
        F2: verdict('F2', { suggestionValid: false }),
        F3: verdict('F3', { verdict: 'refuted' }),
      },
    })

    const { findings } = await verifyFindings(
      [
        finding({ suggestion: 'const total = 0' }),
        finding({ line: 40, suggestion: 'return 0' }),
        finding({ line: 80, suggestion: 'return null' }),
      ],
      scope()
    )

    expect(findings.map(({ suggestion }) => suggestion)).toEqual([null, 'return 0', 'return null'])
  })

  it('keeps a finding no verifier gave a verdict for as proposed, without evidence', async () => {
    respondWith({ F1: verdict('F1') })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings(
      [finding(), finding({ line: 12, severity: 'minor' })],
      options
    )

    expect(findings).toEqual([
      { ...finding(), evidence: 'F1 is real: src/checkout.js:11 has no guard.' },
      finding({ line: 12, severity: 'minor' }),
    ])
    expect(counts).toEqual(stats({ proposed: 2, confirmed: 1, unverified: 1, unanimous: 1 }))
    expect(options.logger.warn).toHaveBeenCalledWith(
      '[review] No verifier gave a verdict for the minor finding at src/checkout.js:12; keeping it as proposed'
    )
  })

  it('applies the verdicts of verifiers that wrapped up and keeps the findings none of them checked as proposed', async () => {
    mockRunReviewAgent.mockResolvedValue({ ...verifierAnswer([verdict('F1')]), wrappedUp: true })

    const { findings, stats: counts } = await verifyFindings([finding(), finding({ line: 12 })], scope())

    expect(findings).toEqual([
      { ...finding(), evidence: 'F1 is real: src/checkout.js:11 has no guard.' },
      finding({ line: 12 }),
    ])
    expect(counts).toEqual(stats({ proposed: 2, confirmed: 1, unverified: 1, unanimous: 1 }))
  })

  it('keeps the findings of a cluster as proposed, unverified, when all its verifiers fail', async () => {
    mockRunReviewAgent.mockRejectedValue(new Error('model unavailable'))
    const options = scope()

    const { findings, stats: counts } = await verifyFindings([finding(), finding({ line: null })], options)

    expect(findings).toEqual([finding({ line: null }), finding()])
    expect(counts).toEqual(stats({ proposed: 2, unverified: 2 }))
    expect(options.logger.warn).toHaveBeenCalledTimes(8)
    for (const focus of ['call-path', 'reproduction', 'refutation']) {
      expect(options.logger.warn).toHaveBeenCalledWith(
        `[review] The ${focus} verifier could not verify the major finding at src/checkout.js:11 (model unavailable)`
      )
    }
    expect(options.logger.warn).toHaveBeenCalledWith(
      '[review] No verifier gave a verdict for the major finding at src/checkout.js; keeping it as proposed'
    )
  })

  it('verifies the most severe clusters first and at most 30, dropping the minor findings left over', async () => {
    const minors = Array.from({ length: 31 }, (_, index) => finding({ severity: 'minor', line: 10 * (index + 1) }))
    const critical = finding({ path: 'src/auth.js', severity: 'critical', title: 'Skips the auth check.' })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings([...minors, critical], options)

    expect(mockRunReviewAgent).toHaveBeenCalledTimes(90)
    expect(clustersVerified()[0]).toEqual(['F32'])
    expect(counts).toEqual(stats({ proposed: 32, confirmed: 30, skipped: 2, unanimous: 30 }))
    expect(findings).toHaveLength(30)
    expect(findings.map(({ line }) => line)).not.toContain(300)
    expect(findings.map(({ line }) => line)).not.toContain(310)
    expect(options.logger.warn).toHaveBeenCalledTimes(1)
    expect(options.logger.warn).toHaveBeenCalledWith(
      '[review] Skipped the verification of the minor finding at src/checkout.js:300, the minor finding at src/checkout.js:310: over the limit of 30 clusters; dropping them'
    )
  })

  it('still posts a critical or major finding left over the verification limit, unverified', async () => {
    const majors = Array.from({ length: 31 }, (_, index) => finding({ line: 10 * (index + 1) }))
    const minor = finding({ path: 'src/cart.js', severity: 'minor' })
    const options = scope()

    const { findings, stats: counts } = await verifyFindings([...majors, minor], options)

    expect(mockRunReviewAgent).toHaveBeenCalledTimes(90)
    expect(counts).toEqual(stats({ proposed: 32, confirmed: 30, unverified: 1, skipped: 1, unanimous: 30 }))
    expect(findings).toHaveLength(31)
    expect(findings).toContainEqual(finding({ line: 310 }))
    expect(findings).not.toContainEqual(minor)
    expect(options.logger.warn).toHaveBeenCalledWith(
      '[review] Skipped the verification of the major finding at src/checkout.js:310: over the limit of 30 clusters; posting them unverified'
    )
    expect(options.logger.warn).toHaveBeenCalledWith(
      '[review] Skipped the verification of the minor finding at src/cart.js:11: over the limit of 30 clusters; dropping them'
    )
  })

  it('runs at most 12 verifiers at once, the three of four clusters', async () => {
    const pending = []
    mockRunReviewAgent.mockImplementation(({ task, onAnswerStart }) => {
      onAnswerStart()
      return new Promise(resolve => pending.push(() => resolve(verifierAnswer(idsOf(task).map(id => verdict(id))))))
    })
    const candidates = [10, 20, 30, 40, 50].map(line => finding({ line }))

    const verifying = verifyFindings(candidates, scope())
    await vi.waitFor(() => expect(mockRunReviewAgent).toHaveBeenCalledTimes(12))
    pending.splice(0).forEach(resolve => resolve())
    await vi.waitFor(() => expect(mockRunReviewAgent).toHaveBeenCalledTimes(15))
    pending.splice(0).forEach(resolve => resolve())

    expect((await verifying).findings).toHaveLength(5)
  })

  it('starts the other verifiers only once the first one starts answering, so they read the prompt it cached', async () => {
    let firstRun = null
    mockRunReviewAgent.mockImplementation(options => {
      if (firstRun) return Promise.resolve(verifierAnswer(idsOf(options.task).map(id => verdict(id))))

      return new Promise(resolve => {
        firstRun = { options, finish: () => resolve(verifierAnswer(idsOf(options.task).map(id => verdict(id)))) }
      })
    })
    const candidates = [10, 20, 30].map(line => finding({ line }))

    const verifying = verifyFindings(candidates, scope())
    await vi.waitFor(() => expect(firstRun).not.toBeNull())
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(mockRunReviewAgent).toHaveBeenCalledTimes(1)

    firstRun.options.onAnswerStart()
    await vi.waitFor(() => expect(mockRunReviewAgent).toHaveBeenCalledTimes(9))
    firstRun.finish()

    expect((await verifying).findings).toHaveLength(3)
  })

  it('hands each verifier the shared context, the cluster as quoted data, its own angle and its own tools', async () => {
    const options = scope({ changes: { status: 'incremental', files: [] } })

    await verifyFindings(
      [
        finding({ startLine: 10, line: 12, suggestion: 'const total = sumItems(cart) ?? 0' }),
        finding({ line: 13, category: 'standards', lens: 'standards', body: 'Breaks CLAUDE.md\n## no comments rule' }),
      ],
      options
    )

    expect(mockRunReviewAgent).toHaveBeenCalledTimes(3)
    const runs = mockRunReviewAgent.mock.calls.map(([run]) => run)
    expect(runs.map(run => run.name)).toEqual([
      'Soporti Review Verifier (call-path)',
      'Soporti Review Verifier (reproduction)',
      'Soporti Review Verifier (refutation)',
    ])
    expect(runs.map(run => run.task.match(ANGLE_RE)[1])).toEqual(['the call path', 'reproduction', 'refutation'])
    const [run] = runs
    expect(run).toEqual(
      expect.objectContaining({
        repoFullName: 'acme-io/app',
        sharedContext: SHARED_CONTEXT,
        channel: 'pr_review_verify',
        subject: 'acme-io/app#7',
        maxTurns: 15,
        logger: options.logger,
      })
    )
    expect(run.signal).toBeInstanceOf(AbortSignal)
    expect(run.tools.map(tool => tool.name)).toEqual([
      'get_file_contents',
      'get_file_diff',
      'query_database',
      'suggest_reviewer',
    ])
    expect(mockBuildDiffTools).toHaveBeenCalledTimes(3)
    expect(mockBuildDiffTools).toHaveBeenCalledWith({
      files: FILES,
      changes: { status: 'incremental', files: [] },
      rootPath: '/tmp/wt-pr-7',
      diffBaseSha: 'merge000',
    })
    expect(run.task).toMatch(/^# Your role: a verifier\n[\s\S]*whose job is to try to REFUTE them/)
    expect(run.task).toMatch(/\n## Your task: verify these findings\n\n/)
    expect(run.task).toContain(
      [
        '### F1 — proposed by the correctness pass',
        '- Path: `src/checkout.js`\n- Lines: 10-12\n- Severity: major\n- Category: bug',
        'Title and body, as the finder wrote them:\n\n> **sumItems throws on an empty cart.**\n> \n> sumItems may throw on an empty cart',
        'Suggestion, replacing lines 10-12:\n\n```\nconst total = sumItems(cart) ?? 0\n```',
      ].join('\n\n')
    )
    expect(run.task).toContain('### F2 — proposed by the standards pass')
    expect(run.task).toContain('> Breaks CLAUDE.md\n> ## no comments rule\n\nSuggestion: none')
  })

  it('lists the data tools and the tools of the overview agent but never runs them', async () => {
    const options = scope()

    await verifyFindings([finding()], options)

    const [, , queryDatabase, suggestReviewer] = mockRunReviewAgent.mock.calls[0][0].tools
    expect(await queryDatabase.invoke({}, '{}')).toMatch(/^query_database is not available to you/)
    expect(await suggestReviewer.invoke({}, '{}')).toMatch(/^suggest_reviewer is not available to you/)
    expect(options.toolkit.dataTools[0].invoke).not.toHaveBeenCalled()
    expect(options.toolkit.overviewTools[0].invoke).not.toHaveBeenCalled()
  })

  it('never runs with more turns than the review limit', async () => {
    mockConfig.review.maxTurns = 8

    await verifyFindings([finding()], scope())

    expect(mockRunReviewAgent.mock.calls.map(([run]) => run.maxTurns)).toEqual([8, 8, 8])
  })

  it('aborts the running verifications and starts no new one when the review is superseded', async () => {
    const controller = new AbortController()
    mockRunReviewAgent.mockImplementation(runUntilAborted)
    const candidates = [10, 20, 30, 40, 50].map(line => finding({ line }))

    const verifying = verifyFindings(candidates, scope({ signal: controller.signal }))
    await vi.waitFor(() => expect(mockRunReviewAgent).toHaveBeenCalledTimes(12))
    controller.abort()

    await expect(verifying).rejects.toThrow('aborted')
    expect(mockRunReviewAgent).toHaveBeenCalledTimes(12)
  })
})

describe('verifyFindings outcomes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockConfig.review.maxTurns = 50
    mockBuildDiffTools.mockReturnValue({ tools: [{ name: 'get_file_diff' }], reviewedPaths: new Set() })
    confirmEverything()
  })

  function outcomeOf(outcomes, title) {
    return outcomes.find(outcome => outcome.proposed.title === title)
  }

  function focusesOf(outcome) {
    return outcome.votes.map(vote => vote.focus)
  }

  it('reports every proposed finding once, with what it became, why it was dropped and the votes of each angle', async () => {
    respondWith({
      F1: verdict('F1'),
      F2: verdict('F2', { verdict: 'downgraded', severity: 'minor' }),
      F3: verdict('F3', { verdict: 'refuted', evidence: 'cart.js:20 already guards it.' }),
      F4: verdict('F4', { verdict: 'duplicate', duplicateOf: 'F1' }),
    })
    const candidates = [
      finding({ title: 'Confirmed.' }),
      finding({ line: 12, title: 'Downgraded.' }),
      finding({ line: 20, severity: 'minor', title: 'Refuted.' }),
      finding({ line: 13, severity: 'minor', title: 'Repeated.' }),
      finding({ line: 40, severity: 'nit', title: 'Nit.' }),
    ]

    const { outcomes } = await verifyFindings(candidates, scope())

    expect(outcomes).toHaveLength(5)
    expect(outcomeOf(outcomes, 'Confirmed.')).toMatchObject({
      proposed: candidates[0],
      finding: { title: 'Confirmed.', severity: 'major' },
      dropReason: null,
    })
    expect(focusesOf(outcomeOf(outcomes, 'Confirmed.'))).toEqual(['call-path', 'reproduction', 'refutation'])
    expect(outcomeOf(outcomes, 'Downgraded.')).toMatchObject({
      proposed: { severity: 'major' },
      finding: { severity: 'minor' },
    })
    expect(outcomeOf(outcomes, 'Refuted.')).toMatchObject({ finding: null, dropReason: 'rejected' })
    expect(outcomeOf(outcomes, 'Refuted.').votes[0]).toMatchObject({
      focus: 'call-path',
      verdict: 'refuted',
      evidence: 'cart.js:20 already guards it.',
    })
    expect(outcomeOf(outcomes, 'Repeated.')).toMatchObject({ finding: null, dropReason: 'duplicate' })
    expect(outcomeOf(outcomes, 'Nit.')).toEqual({
      proposed: candidates[4],
      finding: candidates[4],
      outcome: 'nit',
      unanimous: null,
      votes: [],
      dropReason: null,
    })
  })

  it('keeps the angle of each vote when a verifier did not answer', async () => {
    voteWith({
      'call-path': new Error('model unavailable'),
      reproduction: { F1: verdict('F1') },
      refutation: { F1: verdict('F1', { verdict: 'refuted' }) },
    })

    const { outcomes } = await verifyFindings([finding()], scope())

    expect(outcomes[0].votes.map(({ focus, verdict: vote }) => [focus, vote])).toEqual([
      ['reproduction', 'confirmed'],
      ['refutation', 'refuted'],
    ])
  })

  it('counts a finding no majority backs as rejected by the checks', async () => {
    voteWith({
      'call-path': { F1: verdict('F1', { verdict: 'refuted' }) },
      reproduction: { F1: verdict('F1') },
      refutation: { F1: verdict('F1', { checked: false }) },
    })

    const { outcomes } = await verifyFindings([finding()], scope())

    expect(outcomes[0]).toMatchObject({ finding: null, dropReason: 'rejected' })
    expect(outcomes[0].votes).toHaveLength(3)
  })

  it('reports the findings posted or dropped without votes: unanswered, and over the limit', async () => {
    const majors = Array.from({ length: 30 }, (_, index) => finding({ line: 10 * (index + 1) }))
    const overLimitMajor = finding({ path: 'src/cart.js', title: 'Over the limit, major.' })
    const overLimitMinor = finding({ path: 'src/tax.js', severity: 'minor', title: 'Over the limit, minor.' })
    respondWith({ F1: verdict('F1') })

    const { outcomes } = await verifyFindings([...majors, overLimitMajor, overLimitMinor], scope())

    expect(outcomes).toHaveLength(32)
    expect(outcomeOf(outcomes, 'Over the limit, major.')).toMatchObject({
      finding: overLimitMajor,
      votes: [],
      dropReason: null,
    })
    expect(outcomeOf(outcomes, 'Over the limit, minor.')).toMatchObject({
      finding: null,
      votes: [],
      dropReason: 'over_limit',
    })
    expect(outcomes.filter(outcome => outcome.votes.length === 0 && outcome.finding)).toHaveLength(30)
  })
})
