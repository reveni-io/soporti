import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let calls = []
let findings = []

function makeChain() {
  const call = { steps: {} }

  calls.push(call)

  function record(name) {
    return value => {
      call.steps[name] = value

      return chain
    }
  }

  const chain = {
    from: record('from'),
    where: record('where'),
    orderBy: record('orderBy'),
    then: (resolve, reject) => Promise.resolve(findings).then(resolve, reject),
  }

  return chain
}

vi.mock('./index.js', () => ({ getDb: () => ({ select: () => makeChain() }) }))

const { findReviewOutcome } = await import('./pr-review-result.js')

const DIALECT = new PgDialect()

function pass(lens, proposed, overrides = {}) {
  return { lens, status: 'completed', proposed, wrappedUp: false, ...overrides }
}

function check(focus, verdict, overrides = {}) {
  return { focus, verdict, severity: 'major', checked: true, suggestionValid: false, evidence: '', ...overrides }
}

function row(id, overrides = {}) {
  return {
    id,
    title: `Finding ${id}.`,
    path: 'src/cart/CartDrawer.jsx',
    line: 61,
    lens: 'correctness',
    passPosition: 1,
    proposedSeverity: 'major',
    placement: 'thread',
    dropReason: null,
    checks: [],
    ...overrides,
  }
}

function review(overrides = {}) {
  return {
    id: 40,
    status: 'done',
    recovered: false,
    isPrHead: true,
    notReviewed: [],
    passes: [pass('overview', null), pass('correctness', 2), pass('security', 0)],
    ...overrides,
  }
}

beforeEach(() => {
  calls = []
  findings = []
})

describe('findReviewOutcome', () => {
  it.each(['queued', 'running', 'failed', 'cancelled'])(
    'has no result, gaps nor posted findings for a review that is %s, without reading its findings',
    async status => {
      expect(await findReviewOutcome(review({ status }))).toEqual({ result: null, gaps: null, postedByPass: null })
      expect(calls).toHaveLength(0)
    }
  )

  it('counts where every proposed finding of the review went, in the order it saved them', async () => {
    findings = [
      row(1),
      row(2, { passPosition: 2, placement: 'inline_in_body' }),
      row(3, { passPosition: 3, placement: 'nitpick', proposedSeverity: 'nit' }),
      row(4, { passPosition: 3, placement: 'outside_diff' }),
      row(5, { passPosition: 3, placement: 'cut' }),
    ]

    const outcome = await findReviewOutcome(
      review({ passes: [pass('overview', null), pass('correctness', 1), pass('security', 1), pass('standards', 3)] })
    )

    expect(calls).toHaveLength(1)
    expect(DIALECT.sqlToQuery(calls[0].steps.where).params).toEqual([40])
    expect(outcome.result).toEqual({
      isKept: true,
      proposed: 5,
      inDiff: 1,
      nits: 1,
      outside: 1,
      inBody: 1,
      cut: 1,
      discarded: [],
      unchecked: [],
    })
    expect(outcome.postedByPass).toEqual([0, 1, 1, 2])
  })

  it('says why each discarded finding was dropped and how many of the checks that answered were in favour', async () => {
    findings = [
      row(1),
      row(2, {
        placement: 'dropped',
        dropReason: 'rejected',
        checks: [
          check('call-path', 'refuted', { evidence: 'The key is set in CartItem.' }),
          check('reproduction', 'refuted', { evidence: 'CartItem sets it.' }),
          check('refutation', 'confirmed'),
        ],
      }),
      row(3, {
        placement: 'dropped',
        dropReason: 'rejected',
        checks: [check('call-path', 'confirmed'), check('reproduction', 'pre_existing', { evidence: 'Old line.' })],
      }),
      row(4, {
        placement: 'dropped',
        dropReason: 'duplicate',
        checks: [check('call-path', 'duplicate'), check('reproduction', 'duplicate'), check('refutation', 'confirmed')],
      }),
      row(5, {
        placement: 'dropped',
        dropReason: 'rejected',
        checks: [
          check('call-path', 'confirmed', { checked: false }),
          check('reproduction', 'confirmed', { checked: false }),
          check('refutation', 'refuted', { evidence: 'Not reachable.' }),
        ],
      }),
    ]

    const { result } = await findReviewOutcome(review({ passes: [pass('overview', null), pass('correctness', 5)] }))

    expect(result.proposed).toBe(5)
    expect(
      result.discarded.map(({ id, reason, explanation, inFavour, voters }) => [
        id,
        reason,
        explanation,
        inFavour,
        voters,
      ])
    ).toEqual([
      [2, 'rejected', 'The key is set in CartItem.', 1, 3],
      [3, 'no_majority', null, 1, 2],
      [4, 'duplicate', null, 1, 3],
      [5, 'no_majority', null, 0, 3],
    ])
    expect(result.discarded[0]).toEqual({
      id: 2,
      title: 'Finding 2.',
      path: 'src/cart/CartDrawer.jsx',
      line: 61,
      lens: 'correctness',
      reason: 'rejected',
      explanation: 'The key is set in CartItem.',
      inFavour: 1,
      voters: 3,
    })
  })

  it('lists apart the findings left unchecked over the limit, so the posted, discarded and unchecked add up', async () => {
    findings = [
      row(1, { checks: [] }),
      row(2, { placement: 'dropped', dropReason: 'over_limit', proposedSeverity: 'minor', line: null }),
      row(3, { placement: 'dropped', dropReason: 'rejected', checks: [check('call-path', 'refuted')] }),
    ]

    const { result } = await findReviewOutcome(review({ passes: [pass('overview', null), pass('correctness', 3)] }))

    expect(result.unchecked).toEqual([
      {
        id: 2,
        title: 'Finding 2.',
        path: 'src/cart/CartDrawer.jsx',
        line: null,
        lens: 'correctness',
        severity: 'minor',
      },
    ])
    expect(result.discarded.map(finding => finding.id)).toEqual([3])
    expect(result.proposed).toBe(result.inDiff + result.discarded.length + result.unchecked.length)
  })

  it.each([
    ['the pull request itself', true, 'pull_request'],
    ['the default branch, because the pull request could not be downloaded', false, 'default_branch'],
    ['the diff alone, because there was no copy of the repository', null, 'diff'],
  ])('says the review read %s', async (_label, isPrHead, codeSource) => {
    findings = [row(1), row(2)]

    const { gaps } = await findReviewOutcome(review({ isPrHead, notReviewed: ['src/routes/orders.js'] }))

    expect(gaps).toEqual({ codeSource, notReviewed: ['src/routes/orders.js'] })
  })

  it('does not know the files left out nor the code read by a review done before they were saved', async () => {
    findings = [row(1), row(2)]

    const { gaps } = await findReviewOutcome(review({ isPrHead: null, notReviewed: null }))

    expect(gaps).toEqual({ codeSource: null, notReviewed: null })
  })

  it('does not count what each pass posted when the findings were saved before their pass was', async () => {
    findings = [row(1, { passPosition: null }), row(2, { passPosition: null })]

    const outcome = await findReviewOutcome(review())

    expect(outcome.result).toMatchObject({ isKept: true, proposed: 2 })
    expect(outcome.postedByPass).toBeNull()
  })

  it.each([
    ['saved no findings although its passes proposed some', review(), []],
    ['saved fewer findings than its passes proposed', review(), [row(1)]],
  ])('does not claim a review that %s discarded nothing', async (_label, done, saved) => {
    findings = saved

    const outcome = await findReviewOutcome(done)

    expect(outcome.result).toEqual({ isKept: false, isRecovered: false })
    expect(outcome.postedByPass).toBeNull()
    expect(outcome.gaps).toEqual({ codeSource: 'pull_request', notReviewed: [] })
  })

  it('does not claim a review recovered from GitHub discarded nothing, nor guess where it read the code', async () => {
    findings = [row(1)]

    const outcome = await findReviewOutcome(review({ recovered: true, isPrHead: null, notReviewed: null, passes: [] }))

    expect(outcome).toEqual({
      result: { isKept: false, isRecovered: true },
      gaps: { codeSource: null, notReviewed: null },
      postedByPass: null,
    })
  })

  it('counts a review whose passes proposed nothing as a kept review with no findings', async () => {
    const outcome = await findReviewOutcome(review({ passes: [pass('overview', null), pass('correctness', 0)] }))

    expect(outcome.result).toMatchObject({ isKept: true, proposed: 0, discarded: [], unchecked: [] })
    expect(outcome.postedByPass).toEqual([0, 0])
  })
})
