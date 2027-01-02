import { describe, it, expect } from 'vitest'
import { noFindingsFixture } from './__fixtures__/review-list.js'
import {
  answerModifier,
  answerParts,
  countAnswers,
  countByAnswer,
  describeAnswered,
  describeCheckItem,
  describeChecksTitle,
  describeFindingNews,
  describeLocation,
  describeSeverityCounts,
  describeSilentThread,
  hasNoFindings,
  orderConversation,
  suggestedLines,
} from './finding-text.js'
import { formatClock } from './review-time.js'

const BY_ANSWER = { fixed: 2, declined: 1, closed_unanswered: 1, unanswered: 1 }

const NOW = new Date(2027, 0, 2, 12)
const POSTED_AT = new Date(2027, 0, 1, 10, 13)
const CHECKED_SHA = '8c1f2ab94e0d7c3b21a6'

function finding(fields) {
  return { state: 'unanswered', postedAt: POSTED_AT, replies: [], fixedCheckedSha: null, ...fields }
}

function reply(body, decision = null) {
  return { id: body.length, author: 'marcus-w', body, decision }
}

function pullRequestWith(findings, fields = {}) {
  return { reviewsDone: 1, findings: { ...noFindingsFixture, ...findings }, ...fields }
}

describe('answerModifier', () => {
  it('turns an answer state into a kebab-case class modifier', () => {
    expect(answerModifier('closed_unanswered')).toBe('closed-unanswered')
    expect(answerModifier('fixed')).toBe('fixed')
  })
})

describe('describeSeverityCounts', () => {
  it('names each severity with findings, the most severe first, and skips the ones without', () => {
    expect(describeSeverityCounts({ critical: 0, major: 1, minor: 3, nit: 2 })).toEqual([
      { severity: 'major', text: '1 major' },
      { severity: 'minor', text: '3 minor' },
      { severity: 'nit', text: '2 nit' },
    ])
  })
})

describe('describeAnswered', () => {
  it('counts as answered only the fixed and the declined ones, out of every finding with a thread', () => {
    expect(countAnswers(BY_ANSWER)).toBe(5)
    expect(describeAnswered(BY_ANSWER)).toBe('3 of 5 answered')
  })
})

describe('answerParts', () => {
  it('lists the answers there are in a fixed order, each with its count in words', () => {
    expect(answerParts({ ...BY_ANSWER, declined: 0 }).map(part => part.text)).toEqual([
      '2 fixed',
      '1 closed without an answer',
      '1 without an answer',
    ])
  })
})

describe('hasNoFindings', () => {
  it('is true only for a reviewed pull request without any finding, in a thread or in the text', () => {
    expect(hasNoFindings(pullRequestWith({}))).toBe(true)
    expect(hasNoFindings(pullRequestWith({ inText: 1 }))).toBe(false)
    expect(hasNoFindings(pullRequestWith({ bySeverity: { ...noFindingsFixture.bySeverity, nit: 1 } }))).toBe(false)
    expect(hasNoFindings(pullRequestWith({}, { reviewsDone: 0 }))).toBe(false)
  })
})

describe('countByAnswer', () => {
  it('counts the findings in each answer state, with every state present', () => {
    const findings = [finding({ state: 'fixed' }), finding({ state: 'fixed' }), finding({ state: 'closed_unanswered' })]

    expect(countByAnswer(findings)).toEqual({ fixed: 2, declined: 0, closed_unanswered: 1, unanswered: 0 })
  })
})

describe('describeLocation', () => {
  it('gives the file and its line, or only the file without a line', () => {
    expect(describeLocation({ path: 'src/cart/CartDrawer.jsx', line: 88 })).toBe('src/cart/CartDrawer.jsx:88')
    expect(describeLocation({ path: 'src/cart/CartDrawer.jsx', line: null })).toBe('src/cart/CartDrawer.jsx')
  })
})

describe('describeFindingNews', () => {
  it('warns since when nobody answered a finding that is still open', () => {
    expect(describeFindingNews(finding({}), NOW)).toEqual({
      quote: null,
      note: { text: `Nobody has answered since yesterday at ${formatClock(POSTED_AT)}`, isWarning: true },
    })
    expect(describeFindingNews(finding({ postedAt: null }), NOW).note.text).toBe('Nobody has answered yet')
  })

  it('quotes the last reply even when it took no decision, so it is not read as silence', () => {
    const news = describeFindingNews(finding({ replies: [reply('Why here?'), reply('Still looking.')] }), NOW)

    expect(news).toEqual({ quote: 'Still looking.', note: null })
  })

  it('tells a fix Soporti checked apart from one that was only said', () => {
    const checked = finding({ state: 'fixed', fixedCheckedSha: CHECKED_SHA, replies: [reply('Done.', 'fixed')] })
    const said = finding({ state: 'fixed', replies: [reply('Done in 5e0d7c3.', 'fixed')] })

    expect(describeFindingNews(checked, NOW).note).toEqual({ text: 'Checked by Soporti in', sha: '8c1f2ab' })
    expect(describeFindingNews(said, NOW).note).toEqual({ text: 'Not checked by Soporti yet' })
  })

  it('shows both the decline and the check when Soporti found fixed a finding that was declined', () => {
    const news = describeFindingNews(
      finding({ state: 'fixed', fixedCheckedSha: CHECKED_SHA, replies: [reply('Not doing this.', 'declined')] }),
      NOW
    )

    expect(news).toEqual({
      quote: 'Not doing this.',
      note: { text: 'Declined in the thread. Checked by Soporti in', sha: '8c1f2ab' },
    })
  })

  it('says a thread was closed without an answer, and a fix checked with nobody replying', () => {
    expect(describeFindingNews(finding({ state: 'closed_unanswered' }), NOW).note).toEqual({
      text: 'Closed on GitHub without an answer',
    })
    expect(describeFindingNews(finding({ state: 'fixed', fixedCheckedSha: CHECKED_SHA }), NOW).note.sha).toBe('8c1f2ab')
  })

  it('has nothing to add for a declined finding beyond the reply that declined it', () => {
    const news = describeFindingNews(finding({ state: 'declined', replies: [reply('Out of scope.', 'declined')] }), NOW)

    expect(news).toEqual({ quote: 'Out of scope.', note: null })
  })
})

describe('suggestedLines', () => {
  it('splits the suggested code into lines, without an empty one for its last line break', () => {
    expect(suggestedLines('const a = 1\n  return a\n')).toEqual(['const a = 1', '  return a'])
    expect(suggestedLines('return a')).toEqual(['return a'])
  })
})

describe('describeChecksTitle', () => {
  it('counts the checks in words', () => {
    expect(describeChecksTitle([{}])).toBe('Checked once before posting')
    expect(describeChecksTitle([{}, {}, {}])).toBe('Checked three times before posting')
    expect(describeChecksTitle(Array.from({ length: 7 }, () => ({})))).toBe('Checked 7 times before posting')
  })
})

describe('describeCheckItem', () => {
  it('names what the check tried and how it went', () => {
    expect(
      describeCheckItem({
        focus: 'refutation',
        verdict: 'refuted',
        checked: true,
        evidence: 'The guard returns early.',
      })
    ).toEqual({ focus: 'Tries to prove it wrong.', evidence: 'The guard returns early.', outcome: 'Found it wrong.' })
  })

  it('says what it could not settle, and leaves out what it does not know', () => {
    expect(describeCheckItem({ focus: 'other', verdict: 'other', checked: false, evidence: 'Maybe.' })).toEqual({
      focus: null,
      evidence: 'Maybe.',
      outcome: 'Part of it could not be settled from the code.',
    })
    expect(describeCheckItem({ focus: 'call-path', verdict: 'duplicate', checked: null, evidence: 'Same.' })).toEqual({
      focus: 'Follows the calls.',
      evidence: 'Same.',
      outcome: 'Found it repeats another finding.',
    })
  })
})

describe('orderConversation', () => {
  it('puts the fix Soporti checked among the replies by when each happened', () => {
    const finding = {
      replies: [
        { id: 1, author: 'marcus-w', body: 'Fixed in the last commit.', createdAt: '2027-01-02T09:00:00Z' },
        { id: 2, author: 'dana-reed', body: 'Thanks for the catch.', createdAt: '2027-01-02T09:30:00Z' },
      ],
      fixedCheckedSha: '8c1f2ab94e0d',
      fixedCheckedAt: '2027-01-02T09:17:00Z',
    }

    expect(orderConversation(finding)).toEqual([
      { key: 'reply-1', author: 'marcus-w', at: '2027-01-02T09:00:00Z', body: 'Fixed in the last commit.' },
      { key: 'fix-check', author: null, at: '2027-01-02T09:17:00Z', sha: '8c1f2ab94e0d' },
      { key: 'reply-2', author: 'dana-reed', at: '2027-01-02T09:30:00Z', body: 'Thanks for the catch.' },
    ])
  })

  it('keeps only the replies when Soporti checked no fix, and the check last when its time is unknown', () => {
    const reply = { id: 1, author: 'marcus-w', body: 'Done.', createdAt: '2027-01-02T09:00:00Z' }

    expect(orderConversation({ replies: [reply], fixedCheckedSha: null, fixedCheckedAt: null })).toEqual([
      { key: 'reply-1', author: 'marcus-w', at: reply.createdAt, body: 'Done.' },
    ])
    expect(
      orderConversation({ replies: [reply], fixedCheckedSha: '8c1f2ab94e0d', fixedCheckedAt: null }).map(
        talk => talk.key
      )
    ).toEqual(['reply-1', 'fix-check'])
  })
})

describe('describeSilentThread', () => {
  it('tells a silent thread that is still open from one closed on github', () => {
    expect(describeSilentThread({ state: 'unanswered', replies: [] })).toBe(
      'No answers yet. The thread is still open on GitHub.'
    )
    expect(describeSilentThread({ state: 'closed_unanswered', replies: [] })).toBe(
      'No answers. The thread was closed on GitHub.'
    )
  })

  it('says nothing once someone answered, or when the thread was settled without replies', () => {
    expect(describeSilentThread({ state: 'unanswered', replies: [{ id: 1 }] })).toBeNull()
    expect(describeSilentThread({ state: 'fixed', replies: [] })).toBeNull()
  })
})
