import { describe, it, expect } from 'vitest'
import {
  describeDiscardReason,
  describeFindingPlace,
  describeInFavour,
  describeNotKept,
  describeResultTiles,
} from './review-result-text.js'

const RESULT = {
  isKept: true,
  proposed: 11,
  inDiff: 3,
  nits: 2,
  outside: 1,
  inBody: 0,
  cut: 0,
  discarded: [],
  unchecked: [],
}

function discarded(fields) {
  return { id: 1, title: 'A finding', path: 'src/a.js', line: 3, lens: 'correctness', explanation: null, ...fields }
}

function tilesOf(result, passCount = 18) {
  return describeResultTiles(result, passCount).map(({ label, value, hint }) => [label, value, hint])
}

describe('describeResultTiles', () => {
  it('goes from what the passes proposed to what was discarded and where the rest was posted', () => {
    const rejected = fields => discarded({ reason: 'rejected', inFavour: 0, voters: 3, ...fields })
    const result = { ...RESULT, discarded: [rejected({ id: 1 }), rejected({ id: 2, inFavour: 1 })] }

    expect(tilesOf(result)).toEqual([
      ['Proposed', 11, 'by 18 passes'],
      ['Discarded', 2, 'at least 2 of 3 checks said no'],
      ['In the diff', 3, 'each with its own thread'],
      ['In the review text', 3, '2 nits and 1 outside the changes'],
    ])
  })

  it('says the checks backed every finding when none was discarded, and that nothing went in the text', () => {
    expect(tilesOf({ ...RESULT, proposed: 1, inDiff: 1, nits: 0, outside: 0 }, 1)).toEqual([
      ['Proposed', 1, 'by 1 pass'],
      ['Discarded', 0, 'the checks backed every finding they checked'],
      ['In the diff', 1, 'each with its own thread'],
      ['In the review text', 0, 'no nits and nothing outside the changes'],
    ])
  })

  it('does not claim a majority of no votes for a duplicate, a tie or checks that did not all answer', () => {
    const withDuplicate = [discarded({ reason: 'rejected', voters: 3 }), discarded({ id: 2, reason: 'duplicate' })]
    const withFewerVoters = [
      discarded({ reason: 'rejected', voters: 3 }),
      discarded({ id: 2, reason: 'rejected', voters: 2 }),
    ]
    const hintOf = list => describeResultTiles({ ...RESULT, discarded: list }, 4)[1].hint

    expect(hintOf(withDuplicate)).toBe('the checks did not back them')
    expect(hintOf(withFewerVoters)).toBe('the checks did not back them')
    expect(hintOf([discarded({ reason: 'no_majority', voters: 2 })])).toBe('the checks did not back them')
  })

  it('adds the findings left unchecked and those that did not fit only when there are any', () => {
    const unchecked = [{ id: 7, title: 'B', path: 'b.js', line: 1, lens: 'security', severity: 'minor' }]
    const result = { ...RESULT, inBody: 1, cut: 2, unchecked }

    expect(
      tilesOf(result)
        .map(([label, value, hint]) => [label, value, hint])
        .slice(0, 2)
    ).toEqual([
      ['Proposed', 11, 'by 18 passes'],
      ['Discarded', 0, 'the checks backed every finding they checked'],
    ])
    expect(tilesOf(result).map(([label, value]) => [label, value])).toEqual([
      ['Proposed', 11],
      ['Discarded', 0],
      ['Not checked', 1],
      ['Did not fit', 2],
      ['In the diff', 3],
      ['In the review text', 4],
    ])
    expect(tilesOf(result)[5][2]).toBe('2 nits, 1 outside the changes, and 1 GitHub would not place on a line')
  })
})

describe('describeNotKept', () => {
  it('tells a review recovered from GitHub apart from one whose findings were not kept', () => {
    expect(describeNotKept({ isKept: false, isRecovered: true })).toBe(
      'This review was recovered from GitHub, which only shows what it posted, so Soporti does not know what it discarded.'
    )
    expect(describeNotKept({ isKept: false, isRecovered: false })).toBe(
      'Soporti did not keep what this review proposed and discarded, so it cannot tell them here.'
    )
  })
})

describe('describeDiscardReason', () => {
  it('gives the explanation of the check that voted against, or says why there is none', () => {
    expect(describeDiscardReason({ reason: 'rejected', explanation: 'The key is set in CartItem.' })).toBe(
      'The key is set in CartItem.'
    )
    expect(describeDiscardReason({ reason: 'rejected', explanation: null })).toBe('Most of the checks found it wrong.')
    expect(describeDiscardReason({ reason: 'duplicate', explanation: null })).toBe(
      'It repeats another finding of this review.'
    )
    expect(describeDiscardReason({ reason: 'no_majority', explanation: null })).toBe(
      'No majority of the checks backed it.'
    )
  })
})

describe('describeInFavour', () => {
  it('counts the votes in favour over the checks that answered', () => {
    expect(describeInFavour({ inFavour: 1, voters: 2 })).toBe('1 of 2')
    expect(describeInFavour({ inFavour: 0, voters: 0 })).toBe('No check answered')
  })
})

describe('describeFindingPlace', () => {
  it('gives the line of the file and the name of the pass that proposed it', () => {
    expect(describeFindingPlace(discarded({ lens: 'standards' }))).toEqual({
      location: 'src/a.js:3',
      lens: 'Standards',
    })
    expect(describeFindingPlace(discarded({ line: null, lens: 'custom' }))).toEqual({
      location: 'src/a.js',
      lens: 'custom',
    })
  })
})
