import { describe, it, expect } from 'vitest'
import { readPublishedFinding, readPublishedReview, readPublishedWalkthrough } from './published-review.js'
import { renderInlineComment, renderReviewBody, renderWalkthrough } from './render.js'

const TOKEN = 'ghp_a1b2c3d4e5f60718293a4b5c6d7e8f90abcd'

function finding(overrides = {}) {
  return {
    path: 'src/checkout.js',
    startLine: null,
    line: 11,
    anchorStartLine: null,
    severity: 'major',
    category: 'bug',
    title: 'The total goes negative on refunds.',
    body: 'sumItems subtracts refunds without a floor.\n\nThe charge is then negative.',
    evidence: null,
    suggestion: null,
    fixPrompt: 'Clamp the total to zero in sumItems.',
    ...overrides,
  }
}

function review(overrides = {}) {
  return {
    event: 'COMMENT',
    findings: { inline: [], outside: [], nits: [] },
    output: {
      overview: {
        walkthrough: 'Recomputes the checkout total.\n\nIt now sums the items first.',
        changes: [{ label: 'Checkout', files: ['src/checkout.js'], summary: 'Sums the items.' }],
        effort: 3,
        reviewMinutes: 20,
        diagram: null,
        tests: null,
        previousFindings: null,
      },
      findings: [],
    },
    passes: [{ lens: 'correctness', status: 'completed', wrappedUp: false, note: null }],
    verification: { proposed: 0, confirmed: 0, raised: 0, downgraded: 0, dropped: 0, unverified: 0, skipped: 0 },
    coverage: {
      files: [{ filename: 'src/checkout.js', generated: false, empty: false }],
      reviewedPaths: new Set(['src/checkout.js']),
      notReviewed: [],
    },
    context: {
      trigger: { kind: 'labeled', baseSha: 'base0001', baseRef: 'main', title: 'Fix the checkout total' },
      history: null,
      headSha: 'deadbeef',
      standards: { documents: [], notInlined: [] },
      spec: { configured: false, stories: [] },
    },
    ...overrides,
  }
}

const EARLY_DECEMBER_REVIEW = [
  '**Actionable comments posted: 1** · 🟠 1 major',
  '<details>\n<summary>🧹 Nitpick comments (2)</summary><blockquote>',
  '<details>\n<summary>src/cart.js (2)</summary><blockquote>',
  '`12`: **📐 Maintainability** | **🔵 Nit**',
  '**Name the magic number.**',
  'The 3 is the max quantity.',
  '---',
  '`14`: **📐 Maintainability** | **🔵 Nit**',
  '**Name the other number.**',
  'The 5 is the max discount.',
  '</blockquote></details>',
  '</blockquote></details>',
  '<details>\n<summary>🤖 Prompt for all review comments with AI agents</summary>',
  '```\nVerify each finding against the current code and only fix it if needed.',
  'Inline comments:\nIn @src/checkout.js:\n- At line 11: Clamp the total to zero.\n```',
  '</details>',
  '<details>\n<summary>ℹ️ Review info</summary>',
  [
    '- **Commits:** `base000..deadbee`',
    '- **Trigger:** review request',
    '- **Standards:** none found',
    '- **Spec:** none',
    '- **Passes:** overview, correctness, security, standards, spec',
    '- **Verification:** 3 proposed · 3 confirmed · 0 downgraded · 0 dropped',
  ].join('\n'),
  '</details>',
  '<sub>Automated review by Soporti</sub>',
].join('\n\n')

const EARLY_DECEMBER_APPROVAL = [
  '✅ **Approved**: trivial change, safe to merge',
  '<details>\n<summary>ℹ️ Review info</summary>',
  '- **Commits:** `base000..deadbee`\n- **Trigger:** push\n- **Standards:** none found\n- **Spec:** none',
  '</details>',
  '<sub>Automated review by Soporti</sub>',
].join('\n\n')

const EARLY_DECEMBER_COMMENT = [
  '**🔒 Security** | **🔴 Critical**',
  '**The token is logged.**',
  'logRequest prints the headers.',
  '<details>\n<summary>🤖 Prompt for AI Agents</summary>',
  '```\nVerify this finding against the current code and only fix it if it is still valid.',
  'In @src/log.js around lines 4 - 9: Drop the authorization header before logging.\n```',
  '</details>',
].join('\n\n')

describe('readPublishedReview', () => {
  it('reads a review with findings: not approved, its trigger and the findings left in the text', () => {
    const inline = [finding()]
    const outside = [finding({ line: null, severity: 'minor' })]
    const nits = [finding({ severity: 'nit' }), finding({ severity: 'nit', title: 'Another nit.' })]

    const body = renderReviewBody(review({ findings: { inline, outside, nits } }))

    expect(readPublishedReview(body)).toEqual({ value: { approved: false, kind: 'labeled', textFindings: 3 } })
  })

  it('counts the inline findings as text when they went in the body', () => {
    const inline = [finding(), finding({ title: 'Second.' })]

    const body = renderReviewBody(review({ findings: { inline, outside: [], nits: [] }, isInlineInBody: true }))

    expect(readPublishedReview(body).value.textFindings).toBe(2)
  })

  it('reads a review without findings and an approved one', () => {
    const approvedByGuards = { approve: true, byGuards: true, lowRisk: true, checks: [] }

    expect(readPublishedReview(renderReviewBody(review())).value).toEqual({
      approved: false,
      kind: 'labeled',
      textFindings: 0,
    })
    expect(readPublishedReview(renderReviewBody(review({ event: 'APPROVE' }))).value.approved).toBe(true)
    expect(
      readPublishedReview(renderReviewBody(review({ event: 'APPROVE', autoApprove: approvedByGuards }))).value.approved
    ).toBe(true)
  })

  it('reads the format of early december', () => {
    expect(readPublishedReview(EARLY_DECEMBER_REVIEW)).toEqual({
      value: { approved: false, kind: 'review_requested', textFindings: 2 },
    })
    expect(readPublishedReview(EARLY_DECEMBER_APPROVAL)).toEqual({
      value: { approved: true, kind: 'synchronize', textFindings: 0 },
    })
  })

  it('maps every trigger back to its kind and leaves an unknown one empty', () => {
    const withTrigger = trigger => EARLY_DECEMBER_APPROVAL.replace('**Trigger:** push', `**Trigger:** ${trigger}`)

    expect(readPublishedReview(withTrigger('label')).value.kind).toBe('labeled')
    expect(readPublishedReview(withTrigger('mention')).value.kind).toBe('mention_command')
    expect(readPublishedReview(withTrigger('constructor')).value.kind).toBeNull()
    expect(readPublishedReview(EARLY_DECEMBER_APPROVAL.replace(/<details>[\s\S]*<\/details>\n\n/, '')).value.kind).toBe(
      null
    )
  })

  it('ignores the format of soporti when it sits inside a code block of a finding', () => {
    const fake =
      '```md\n<details>\n<summary>🧹 Nitpick comments (9)</summary><blockquote>\n\n</blockquote></details>\n```'
    const nits = [finding({ severity: 'nit', body: `The docs quote:\n\n${fake}` })]

    const body = renderReviewBody(review({ findings: { inline: [], outside: [], nits } }))

    expect(readPublishedReview(body).value.textFindings).toBe(1)
  })

  it('returns null for what the same user wrote that is not a review of soporti', () => {
    expect(readPublishedReview('')).toBeNull()
    expect(readPublishedReview(null)).toBeNull()
    expect(readPublishedReview('LGTM')).toBeNull()
    expect(readPublishedReview('```\n<sub>Automated review by Soporti</sub>\n```')).toBeNull()
  })

  it('flags a review of soporti it cannot read', () => {
    expect(readPublishedReview('Something else\n\n<sub>Automated review by Soporti</sub>')).toEqual({
      error: 'unknown header',
    })
  })
})

describe('readPublishedFinding', () => {
  it('reads back every field of a posted finding', () => {
    const posted = finding({
      startLine: 10,
      line: 12,
      anchorStartLine: 10,
      evidence: 'src/cart.js:40 subtracts refunds.',
      suggestion: 'const total = sumItems(cart)\n\nvalidate(total)',
    })

    expect(readPublishedFinding(renderInlineComment(posted), 'src/checkout.js')).toEqual({
      value: {
        severity: 'major',
        category: 'bug',
        path: 'src/checkout.js',
        startLine: 10,
        line: 12,
        title: 'The total goes negative on refunds.',
        body: 'sumItems subtracts refunds without a floor.\n\nThe charge is then negative.',
        evidence: 'src/cart.js:40 subtracts refunds.',
        suggestion: 'const total = sumItems(cart)\n\nvalidate(total)',
        fixPrompt: 'Clamp the total to zero in sumItems.',
      },
    })
  })

  it('reads a proposed fix, a single line and a finding without a line', () => {
    const proposedFix = finding({ startLine: 2, line: 21, suggestion: 'const total = 0' })
    const single = finding({ category: 'standards', severity: 'minor' })
    const fileWide = finding({ line: null, fixPrompt: 'Split the file.\nKeep the exports.' })

    expect(readPublishedFinding(renderInlineComment(proposedFix), 'src/checkout.js').value).toMatchObject({
      startLine: 2,
      line: 21,
      suggestion: 'const total = 0',
    })
    expect(readPublishedFinding(renderInlineComment(single), 'src/checkout.js').value).toMatchObject({
      category: 'standards',
      severity: 'minor',
      startLine: null,
      line: 11,
      evidence: null,
      suggestion: null,
    })
    expect(readPublishedFinding(renderInlineComment(fileWide), 'src/checkout.js').value).toMatchObject({
      line: null,
      fixPrompt: 'Split the file.\nKeep the exports.',
    })
  })

  it('reads the format of early december', () => {
    expect(readPublishedFinding(EARLY_DECEMBER_COMMENT, 'src/log.js').value).toMatchObject({
      severity: 'critical',
      category: 'security',
      startLine: 4,
      line: 9,
      title: 'The token is logged.',
      body: 'logRequest prints the headers.',
      fixPrompt: 'Drop the authorization header before logging.',
    })
  })

  it('keeps what looks like a section of the comment inside a code block in the body', () => {
    const body = 'Compare:\n\n```\n<details>\n<summary>🤖 Prompt for AI Agents</summary>\n\nfake\n\n</details>\n```'

    expect(readPublishedFinding(renderInlineComment(finding({ body })), 'src/checkout.js').value).toMatchObject({
      body,
      fixPrompt: 'Clamp the total to zero in sumItems.',
    })
  })

  it('redacts secrets in what it reads', () => {
    const posted = `**🐛 Bug** | **🟠 Major**\n\n**Leaks ${TOKEN}**\n\nThe value ${TOKEN} is hardcoded.\n\n<details>\n<summary>🤖 Prompt for AI Agents</summary>\n\n\`\`\`\nVerify.\n\nIn @src/a.js at line 3: Remove ${TOKEN}.\n\`\`\`\n\n</details>`

    const { value } = readPublishedFinding(posted, 'src/a.js')

    expect(JSON.stringify(value)).not.toContain(TOKEN)
    expect(value.title).toBe('Leaks [redacted]')
  })

  it('returns null for a comment that is not in the format of a finding', () => {
    expect(readPublishedFinding('Thanks, fixed.', 'src/checkout.js')).toBeNull()
    expect(readPublishedFinding('', 'src/checkout.js')).toBeNull()
  })

  it('flags a finding it cannot read', () => {
    const noPrompt = renderInlineComment(finding()).replace('In @src/checkout.js', 'In @src/other.js')
    const unknownSeverity = renderInlineComment(finding()).replace('🟠 Major', '🟣 Urgent')

    expect(readPublishedFinding(noPrompt, 'src/checkout.js')).toEqual({ error: 'unknown prompt for AI agents' })
    expect(readPublishedFinding(unknownSeverity, 'src/checkout.js')).toEqual({ error: 'unknown badges or title' })
  })

  it('reads a finding whose body quotes a line of inline code starting with three backticks', () => {
    const posted = renderInlineComment(finding({ body: 'Use ```total``` here.\n\nThen return it.' }))

    expect(readPublishedFinding(posted, 'src/checkout.js').value.body).toBe('Use ```total``` here.\n\nThen return it.')
  })
})

describe('readPublishedWalkthrough', () => {
  function walkthrough(overrides = {}) {
    return { ...review(), ciStatus: null, reviewerLogin: 'soporti-bot', ...overrides }
  }

  it('reads the summary, the merge risk, the effort and the commit it describes', () => {
    const comment = renderWalkthrough(walkthrough({ reviewers: { login: 'ana', knowledge: 3, load: 1 } }))

    expect(readPublishedWalkthrough(comment)).toEqual({
      value: {
        commit: 'deadbee',
        risk: 'low',
        effort: 3,
        summary: 'Recomputes the checkout total.\n\nIt now sums the items first.',
      },
    })
  })

  it('reads the risk of a blocking finding and leaves the summary and effort empty without an overview', () => {
    const output = { overview: null, findings: [finding({ severity: 'critical', title: 'Deletes every order.' })] }

    expect(readPublishedWalkthrough(renderWalkthrough(walkthrough({ output, reviewerLogin: null })))).toEqual({
      value: { commit: 'deadbee', risk: 'high', effort: null, summary: null },
    })
  })

  it('takes the last merge risk line when the summary quotes one', () => {
    const overview = { ...review().output.overview, walkthrough: '**Merge risk:** 🔴 High · quoted' }

    const comment = renderWalkthrough(walkthrough({ output: { overview, findings: [] } }))

    expect(readPublishedWalkthrough(comment).value).toMatchObject({
      risk: 'low',
      summary: '**Merge risk:** 🔴 High · quoted',
    })
  })

  it('returns null for a comment that is not a walkthrough', () => {
    expect(readPublishedWalkthrough('Thanks for the review')).toBeNull()
    expect(readPublishedWalkthrough('```\n<!-- soporti:walkthrough -->\n## 📝 Walkthrough\n```')).toBeNull()
  })

  it('flags a walkthrough it cannot read', () => {
    const comment = renderWalkthrough(walkthrough())
    const heading = '<!-- soporti:walkthrough -->\n## 📝 Walkthrough'

    expect(readPublishedWalkthrough(`${heading}\n\nCut short`)).toEqual({ error: 'unknown merge risk' })
    expect(readPublishedWalkthrough(comment.replace('Last reviewed commit', 'Reviewed'))).toEqual({
      error: 'unknown last reviewed commit',
    })
  })
})
