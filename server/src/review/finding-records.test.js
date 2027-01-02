import { describe, it, expect } from 'vitest'

const { describeFindings } = await import('./finding-records.js')

const GITHUB_TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'

function finding(overrides = {}) {
  return {
    path: 'src/cart.js',
    startLine: null,
    line: 11,
    severity: 'major',
    category: 'bug',
    title: 'The total ignores the discount.',
    body: 'sumItems never subtracts the discount.',
    suggestion: null,
    fixPrompt: 'Subtract the discount in sumItems.',
    lens: 'correctness',
    passPosition: 1,
    ...overrides,
  }
}

function vote(focus, overrides = {}) {
  return {
    id: 'F1',
    verdict: 'confirmed',
    severity: 'major',
    checked: true,
    duplicateOf: null,
    suggestionValid: false,
    evidence: 'src/cart.js:11 has no discount.',
    focus,
    ...overrides,
  }
}

function kept(proposed, overrides = {}) {
  const verified = { ...proposed, evidence: 'src/cart.js:11 has no discount.', ...overrides }

  return { proposed, finding: verified, votes: [vote('call-path'), vote('reproduction')], dropReason: null }
}

function dropped(proposed, dropReason, votes = [vote('refutation', { verdict: 'refuted' })]) {
  return { proposed, finding: null, votes, dropReason }
}

function unchecked(proposed) {
  return { proposed, finding: proposed, votes: [], dropReason: null }
}

function anchored(verified) {
  return { ...verified, anchorStartLine: null }
}

function placements(rows) {
  return rows.map(row => row.placement)
}

describe('describeFindings', () => {
  it('saves every proposed finding once, so the posted and the dropped add up to what the review proposed', () => {
    const confirmed = kept(finding({ title: 'Confirmed.' }))
    const raised = kept(finding({ severity: 'minor', title: 'Raised.' }), { severity: 'critical' })
    const rejected = dropped(finding({ title: 'Rejected.' }), 'rejected')
    const repeated = dropped(finding({ title: 'Repeated.' }), 'duplicate')
    const overLimit = dropped(finding({ severity: 'minor', title: 'Over the limit.' }), 'over_limit', [])
    const outside = unchecked(finding({ path: 'src/tax.js', title: 'Outside the diff.' }))
    const nit = unchecked(finding({ severity: 'nit', title: 'Nit.' }))
    const outcomes = [confirmed, raised, rejected, repeated, overLimit, outside, nit]
    const placed = {
      inline: [anchored(raised.finding), anchored(confirmed.finding)],
      outside: [outside.finding],
      nits: [nit.finding],
    }

    const rows = describeFindings({ outcomes, placed, isInlineInBody: false })

    expect(rows).toHaveLength(outcomes.length)
    expect(rows.map(({ title, placement, dropReason }) => [title, placement, dropReason])).toEqual([
      ['Confirmed.', 'thread', null],
      ['Raised.', 'thread', null],
      ['Rejected.', 'dropped', 'rejected'],
      ['Repeated.', 'dropped', 'duplicate'],
      ['Over the limit.', 'dropped', 'over_limit'],
      ['Outside the diff.', 'outside_diff', null],
      ['Nit.', 'nitpick', null],
    ])
    expect(rows[1]).toMatchObject({ proposedSeverity: 'minor', finalSeverity: 'critical' })
    expect(rows[2]).toMatchObject({ proposedSeverity: 'major', finalSeverity: null })
    expect(rows[4].checks).toEqual([])
    expect(rows[6].checks).toEqual([])
  })

  it('keeps what the finding was, the pass that proposed it, the comment and thread it opened and what each check voted, from which angle and with which evidence', () => {
    const outcome = kept(finding({ startLine: 9, suggestion: 'return total - discount' }), { suggestion: null })
    const posted = anchored(outcome.finding)

    const [row] = describeFindings({
      outcomes: [outcome],
      placed: { inline: [posted], outside: [], nits: [] },
      isInlineInBody: false,
      links: new Map([[posted, { githubCommentId: '4224005529', githubThreadId: 'PRRT_discount' }]]),
    })

    expect(row).toEqual({
      proposedSeverity: 'major',
      finalSeverity: 'major',
      category: 'bug',
      lens: 'correctness',
      passPosition: 1,
      path: 'src/cart.js',
      startLine: 9,
      line: 11,
      title: 'The total ignores the discount.',
      body: 'sumItems never subtracts the discount.',
      suggestion: null,
      fixPrompt: 'Subtract the discount in sumItems.',
      evidence: 'src/cart.js:11 has no discount.',
      placement: 'thread',
      dropReason: null,
      githubCommentId: '4224005529',
      githubThreadId: 'PRRT_discount',
      checks: [
        {
          focus: 'call-path',
          verdict: 'confirmed',
          severity: 'major',
          checked: true,
          suggestionValid: false,
          evidence: 'src/cart.js:11 has no discount.',
        },
        {
          focus: 'reproduction',
          verdict: 'confirmed',
          severity: 'major',
          checked: true,
          suggestionValid: false,
          evidence: 'src/cart.js:11 has no discount.',
        },
      ],
    })
  })

  it('keeps a finding with a thread without ids when its comment could not be linked', () => {
    const linked = kept(finding())
    const unlinked = kept(finding({ line: 12 }))
    const placed = { inline: [anchored(linked.finding), anchored(unlinked.finding)], outside: [], nits: [] }
    const links = new Map([[placed.inline[0], { githubCommentId: '1', githubThreadId: 'PRRT_one' }]])

    const rows = describeFindings({ outcomes: [linked, unlinked], placed, isInlineInBody: false, links })

    expect(
      rows.map(({ placement, githubCommentId, githubThreadId }) => [placement, githubCommentId, githubThreadId])
    ).toEqual([
      ['thread', '1', 'PRRT_one'],
      ['thread', null, null],
    ])
  })

  it('saves the comments GitHub rejected as posted in the review text', () => {
    const outcome = kept(finding())

    const rows = describeFindings({
      outcomes: [outcome],
      placed: { inline: [anchored(outcome.finding)], outside: [], nits: [] },
      isInlineInBody: true,
    })

    expect(placements(rows)).toEqual(['inline_in_body'])
  })

  it('tells apart the findings the review text left out for its length from the posted and the dropped ones', () => {
    const nits = Array.from({ length: 16 }, (_, index) => unchecked(finding({ severity: 'nit', line: index + 1 })))
    const outside = Array.from({ length: 101 }, (_, index) => unchecked(finding({ path: 'lib/tax.js', line: index })))
    const placed = { inline: [], outside: outside.map(({ finding: f }) => f), nits: nits.map(({ finding: f }) => f) }

    const rows = describeFindings({ outcomes: [...nits, ...outside], placed, isInlineInBody: false })

    expect(rows.filter(row => row.placement === 'nitpick')).toHaveLength(15)
    expect(rows.filter(row => row.placement === 'outside_diff')).toHaveLength(100)
    expect(rows.filter(row => row.placement === 'cut').map(row => [row.path, row.line])).toEqual([
      ['src/cart.js', 16],
      ['lib/tax.js', 100],
    ])
  })

  it('cuts the rejected comments past the length of the review text', () => {
    const outcomes = Array.from({ length: 101 }, (_, index) => kept(finding({ line: index + 1 })))
    const placed = { inline: outcomes.map(outcome => anchored(outcome.finding)), outside: [], nits: [] }

    const rows = describeFindings({ outcomes, placed, isInlineInBody: true })

    expect(rows.filter(row => row.placement === 'inline_in_body')).toHaveLength(100)
    expect(rows.at(-1)).toMatchObject({ line: 101, placement: 'cut' })
  })

  it('places two identical findings on the same line once each', () => {
    const first = kept(finding())
    const second = kept(finding())

    const rows = describeFindings({
      outcomes: [first, second],
      placed: { inline: [anchored(first.finding), anchored(second.finding)], outside: [], nits: [] },
      isInlineInBody: false,
    })

    expect(placements(rows)).toEqual(['thread', 'thread'])
  })

  it('never keeps a secret, not even in a dropped finding or the evidence of its votes', () => {
    const leaky = finding({
      path: `src/${GITHUB_TOKEN}.js`,
      title: `Token ${GITHUB_TOKEN} in the code.`,
      body: `It hardcodes ${GITHUB_TOKEN}.`,
      suggestion: `const token = '${GITHUB_TOKEN}'`,
      fixPrompt: `Remove ${GITHUB_TOKEN}.`,
    })
    const outcome = dropped(leaky, 'rejected', [vote('refutation', { verdict: 'refuted', evidence: GITHUB_TOKEN })])

    const [row] = describeFindings({ outcomes: [outcome], placed: { inline: [], outside: [], nits: [] } })

    expect(JSON.stringify(row)).not.toContain(GITHUB_TOKEN)
    expect(row).toMatchObject({
      path: 'src/[redacted].js',
      title: 'Token [redacted] in the code.',
      body: 'It hardcodes [redacted].',
      suggestion: "const token = '[redacted]'",
      fixPrompt: 'Remove [redacted].',
    })
    expect(row.checks[0].evidence).toBe('[redacted]')
  })

  it('never keeps a secret in the evidence of a posted finding', () => {
    const outcome = kept(finding({ severity: 'nit' }), { evidence: `Found ${GITHUB_TOKEN}.` })

    const [row] = describeFindings({
      outcomes: [outcome],
      placed: { inline: [], outside: [], nits: [outcome.finding] },
      isInlineInBody: false,
    })

    expect(row.evidence).toBe('Found [redacted].')
  })
})
