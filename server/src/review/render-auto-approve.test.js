import { describe, it, expect } from 'vitest'
import { describeJevPass, renderAutoApprove, renderJevAnswers } from './render-auto-approve.js'

function row(question, { flagged = false, unsure = false, confidence = 0.9 } = {}) {
  return { questionId: question, question, answer: 'No', confidence, flagged, unsure }
}

function check(guard, rows = [row('Is it risky?')]) {
  return { guard, answered: true, reason: null, setVersion: 4, minConfidence: 0.75, rows }
}

function autoApprove(overrides = {}) {
  return {
    approve: true,
    byGuards: true,
    lowRisk: true,
    checks: [check('GitHub Review PR'), check('Payments')],
    ...overrides,
  }
}

describe('renderAutoApprove', () => {
  it('says every guard passed raised no warning, so Soporti approved the PR', () => {
    const text = renderAutoApprove(autoApprove())

    expect(text).toContain('✅ Guards · no warnings')
    expect(text).toContain(
      'Soporti passed this PR through the **GitHub Review PR** and **Payments** guards, and none raised a warning, so it approved it.'
    )
  })

  it('says why a PR whose guards raised no warning was not approved', () => {
    const skipped = { guard: 'Legal', answered: false, reason: 'No API key saved', rows: [] }

    const notApproved = { approve: false, byGuards: false }

    const notLowRisk = renderAutoApprove(autoApprove({ ...notApproved, lowRisk: false }))
    const guardSkipped = renderAutoApprove(autoApprove({ ...notApproved, checks: [check('Payments'), skipped] }))
    const onlyAsked = renderAutoApprove(autoApprove(notApproved))

    expect(notLowRisk).toContain('✅ Guards · no warnings')
    expect(notLowRisk).toContain(
      'none raised a warning, but it did not approve it because the review is not low risk: a pass proposed a critical or major finding, a file was not reviewed or a pass did not finish. Review it as usual.'
    )
    expect(guardSkipped).toContain(
      'Soporti passed this PR through the **Payments** guard, and none raised a warning, but it did not approve it because not every guard could run, and without them it approves only a trivial change. Review it as usual. The **Legal** guard could not run (No API key saved).'
    )
    expect(onlyAsked).toContain(
      'but it did not approve it because only the guards a `Use the guards:` line of the base branch’s `REVIEW.md` names can approve a PR that is not trivial. Review it as usual.'
    )
  })

  it('names the guards that warned', () => {
    const text = renderAutoApprove(
      autoApprove({
        approve: false,
        checks: [check('GitHub Review PR'), check('Payments', [row('Fees?', { flagged: true })])],
      })
    )

    expect(text).toContain('⛔ Guards · not approved')
    expect(text).toContain(
      'Soporti did not approve this PR because the **Payments** guard raised a warning. Review it as usual.'
    )
  })

  it('says which guards could not run', () => {
    const skipped = { guard: 'Legal', answered: false, reason: 'No API key saved', rows: [] }

    const alone = renderAutoApprove(autoApprove({ approve: false, checks: [skipped] }))
    const trivial = renderAutoApprove(autoApprove({ byGuards: false, checks: [check('Payments'), skipped] }))

    expect(alone).toContain('⚪ Guards · could not run')
    expect(alone).toContain('The **Legal** guard could not run (No API key saved). The usual rule decided.')
    expect(trivial).toContain(
      'Soporti passed this PR through the **Payments** guard, and none raised a warning. It approved it as a trivial change. The **Legal** guard could not run (No API key saved).'
    )
  })

  it('renders nothing when no guard ran', () => {
    expect(renderAutoApprove(null)).toBeNull()
  })
})

describe('renderJevAnswers', () => {
  it('lists the answers of each guard that answered, with the warnings', () => {
    const text = renderJevAnswers(
      autoApprove({
        checks: [
          check('Payments', [row('Fees?', { flagged: true }), row('Big?', { unsure: true, confidence: 0.5 })]),
          { guard: 'Legal', answered: false, reason: 'Jev calls are off', rows: [] },
        ],
      })
    )

    expect(text).toContain('🛡️ Payments · 2 warnings · set v4')
    expect(text).toContain('| Fees? | No | 90 | ⛔ Warning |')
    expect(text).toContain('| Big? | No | 50 | ⛔ Warning (not sure: 50 < 75) |')
    expect(text).not.toContain('Legal')
  })

  it('says a question got no answer instead of comparing its confidence', () => {
    const missing = { ...row('Big?', { unsure: true, confidence: 0 }), answer: null }
    const text = renderJevAnswers(autoApprove({ checks: [{ ...check('Payments', [missing]), minConfidence: null }] }))

    expect(text).toContain('| Big? | no answer | 0 | ⛔ Warning (no answer) |')
  })

  it('renders nothing when no guard answered', () => {
    expect(renderJevAnswers(autoApprove({ checks: [] }))).toBeNull()
    expect(renderJevAnswers(null)).toBeNull()
  })
})

describe('describeJevPass', () => {
  it('names the guards that ran, and says when one could not', () => {
    expect(describeJevPass(autoApprove())).toBe(', guards (GitHub Review PR, Payments)')
    expect(describeJevPass(autoApprove({ checks: [{ guard: 'Legal', answered: false, rows: [] }] }))).toBe(
      ', guards (Legal) (⚠️ unavailable)'
    )
    expect(describeJevPass(null)).toBe('')
  })
})
