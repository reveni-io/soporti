import { describe, it, expect } from 'vitest'
import { canReviewAgain, describeGaps } from './review-gaps-text.js'

const GAPS = { codeSource: 'pull_request', notReviewed: [] }

function pass(fields) {
  return { lens: 'correctness', part: null, parts: null, paths: null, status: 'completed', wrappedUp: false, ...fields }
}

function review(fields) {
  return { status: 'done', state: 'open', repoFullName: 'acme/shop', prNumber: 1284, passes: [], gaps: GAPS, ...fields }
}

function sentencesOf(gaps) {
  return gaps.items.map(item => item.parts.map(part => part.text).join(''))
}

describe('describeGaps', () => {
  it('has nothing to say about a review that covered everything', () => {
    expect(describeGaps(review({ passes: [pass({})] }))).toBeNull()
  })

  it('names a pass that ran out of turns and the files it did not finish, with the folders in code', () => {
    const paths = Array.from({ length: 10 }, (_, index) => `src/routes/file${index}.js`)
    const gaps = describeGaps(review({ passes: [pass({ part: 3, parts: 4, paths, wrappedUp: true })] }))

    expect(gaps.title).toBe('One thing was left out')
    expect(sentencesOf(gaps)).toEqual([
      'Correctness, part 3 of 4, ran out of turns. 10 files in src/routes were not fully reviewed.',
    ])
    expect(gaps.items[0].parts.filter(part => part.isMono).map(part => part.text)).toEqual(['src/routes'])
  })

  it('names a pass that failed, over the whole pull request or over its own files', () => {
    const gaps = describeGaps(
      review({
        passes: [
          pass({ lens: 'security', status: 'failed' }),
          pass({ status: 'failed', paths: ['src/a.js'] }),
          pass({ lens: 'overview', status: 'failed' }),
        ],
      })
    )

    expect(gaps.title).toBe('Three things were left out')
    expect(sentencesOf(gaps)).toEqual([
      'Security failed. The pull request was not reviewed for it.',
      'Correctness failed. 1 file in src was not reviewed for it.',
      'Overview failed.',
    ])
  })

  it('counts the standards files that failed or ran out of turns together', () => {
    const standards = fields => pass({ lens: 'standards', paths: ['a.js'], ...fields })
    const gaps = describeGaps(
      review({
        passes: [standards({ status: 'failed' }), standards({ status: 'failed' }), standards({ wrappedUp: true })],
      })
    )

    expect(sentencesOf(gaps)).toEqual([
      'The standards check failed on 2 files.',
      'The standards check ran out of turns on 1 file.',
    ])
  })

  it('lists the changed files no pass reviewed, up to five', () => {
    const notReviewed = ['a.js', 'b.js', 'c.js', 'd.js', 'e.js', 'f.js', 'g.js']
    const gaps = describeGaps(review({ gaps: { ...GAPS, notReviewed } }))

    expect(sentencesOf(gaps)).toEqual([
      '7 files were not reviewed by any pass: a.js, b.js, c.js, d.js, e.js and 2 more.',
    ])
    expect(sentencesOf(describeGaps(review({ gaps: { ...GAPS, notReviewed: ['a.js'] } })))).toEqual([
      '1 file was not reviewed by any pass: a.js.',
    ])
  })

  it('says when Soporti worked with the default branch or with the diff alone', () => {
    const sentenceFor = codeSource => sentencesOf(describeGaps(review({ gaps: { ...GAPS, codeSource } })))

    expect(sentenceFor('default_branch')).toEqual([
      'The pull request could not be downloaded. Soporti worked with the diff and the default branch.',
    ])
    expect(sentenceFor('diff')).toEqual(['Soporti had no copy of the repository and worked with the diff alone.'])
  })

  it('shows no gap it does not know of: an older review, one recovered from GitHub or one that did not finish', () => {
    const unknown = { codeSource: null, notReviewed: null }

    expect(describeGaps(review({ passes: [pass({ wrappedUp: null })], gaps: unknown }))).toBeNull()
    expect(describeGaps(review({ gaps: null }))).toBeNull()
    expect(describeGaps(review({ status: 'failed', passes: [pass({ status: 'failed' })], gaps: null }))).toBeNull()
  })
})

describe('canReviewAgain', () => {
  const IDLE = { running: [], waiting: [] }
  const SAME = { repoFullName: 'acme/shop', prNumber: 1284 }

  it('offers a new review of an open pull request that nothing reviews now', () => {
    expect(canReviewAgain(review({}), { running: [{ repoFullName: 'acme/ui', prNumber: 1284 }], waiting: [] })).toBe(
      true
    )
  })

  it('does not offer it for a closed or merged pull request, nor while another review of it waits or runs', () => {
    expect(canReviewAgain(review({ state: 'closed' }), IDLE)).toBe(false)
    expect(canReviewAgain(review({ state: 'merged' }), IDLE)).toBe(false)
    expect(canReviewAgain(review({}), { running: [SAME], waiting: [] })).toBe(false)
    expect(canReviewAgain(review({}), { running: [], waiting: [SAME] })).toBe(false)
  })
})
