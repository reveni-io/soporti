import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewResult from './ReviewResult.jsx'

const RESULT = {
  isKept: true,
  isRecovered: false,
  proposed: 11,
  inDiff: 3,
  nits: 2,
  outside: 1,
  inBody: 0,
  cut: 0,
  discarded: [{ id: 1, reason: 'rejected', voters: 3, inFavour: 0 }],
  unchecked: [],
}

const PASSES = Array.from({ length: 4 }, () => ({ lens: 'security', status: 'completed' }))

function tilesOf(region) {
  return within(region)
    .getAllByRole('listitem')
    .map(item => item.textContent)
}

describe('ReviewResult', () => {
  it('goes from what the passes proposed to what it discarded and where the rest was posted', () => {
    render(<ReviewResult review={{ status: 'done', passes: PASSES, result: RESULT }} />)

    expect(tilesOf(screen.getByRole('region', { name: 'From proposed to posted' }))).toEqual([
      'Proposed11by 4 passes',
      'Discarded1at least 2 of 3 checks said no',
      'In the diff3each with its own thread',
      'In the review text32 nits and 1 outside the changes',
    ])
  })

  it('shows the findings left unchecked and those that did not fit apart, only when there are any', () => {
    const unchecked = [{ id: 9, title: 'B', path: 'b.js', line: 2, lens: 'security', severity: 'minor' }]

    render(<ReviewResult review={{ status: 'done', passes: PASSES, result: { ...RESULT, cut: 1, unchecked } }} />)

    const tiles = tilesOf(screen.getByRole('region', { name: 'From proposed to posted' }))

    expect(tiles).toContain('Not checked1over the limit of checks, left out')
    expect(tiles).toContain('Did not fit1passed the checks, but the review text was full')
  })

  it('never says nothing was discarded when the review did not keep what it proposed', () => {
    render(<ReviewResult review={{ status: 'done', passes: PASSES, result: { isKept: false, isRecovered: false } }} />)

    expect(
      screen.getByText('Soporti did not keep what this review proposed and discarded, so it cannot tell them here.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'From proposed to posted' })).not.toBeInTheDocument()
    expect(screen.queryByText('Discarded')).not.toBeInTheDocument()
  })
})
