import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewPasses from './ReviewPasses.jsx'

const NOW = new Date('2027-01-01T12:00:00Z')

const REVIEW = {
  status: 'running',
  step: 'finding',
  restarts: 0,
  finishedAt: null,
  changedFiles: 42,
  passes: [
    {
      lens: 'overview',
      part: null,
      parts: null,
      paths: null,
      status: 'completed',
      startedAt: null,
      durationMs: 48_000,
      proposed: null,
    },
    {
      lens: 'correctness',
      part: 1,
      parts: 2,
      paths: ['db/schema.sql', 'test/a.test.js'],
      status: 'completed',
      startedAt: null,
      durationMs: 190_000,
      proposed: 2,
    },
    {
      lens: 'correctness',
      part: 2,
      parts: 2,
      paths: ['src/jobs/a.js'],
      status: 'running',
      startedAt: '2027-01-01T11:54:55Z',
      durationMs: null,
      proposed: null,
    },
    {
      lens: 'standards',
      part: null,
      parts: null,
      paths: ['a.js'],
      status: 'completed',
      startedAt: null,
      durationMs: 1000,
      proposed: 4,
    },
    {
      lens: 'standards',
      part: null,
      parts: null,
      paths: ['b.js'],
      status: 'waiting',
      startedAt: null,
      durationMs: null,
      proposed: null,
    },
  ],
}

function cellsOf(row) {
  return within(row)
    .getAllByRole('cell')
    .map(cell => cell.textContent)
}

describe('ReviewPasses', () => {
  it('counts the passes done and what they found so far', () => {
    render(<ReviewPasses review={REVIEW} now={NOW} />)

    expect(screen.getByRole('heading', { name: '3 of 5 passes done' })).toBeInTheDocument()
    expect(screen.getByText('6 possible problems so far, still to be checked')).toBeInTheDocument()
  })

  it('shows one row per pass, with the standards passes together in one', () => {
    render(<ReviewPasses review={REVIEW} now={NOW} />)

    const table = screen.getByRole('table')

    expect(
      within(table)
        .getAllByRole('columnheader')
        .map(header => header.textContent)
    ).toEqual(['Pass', 'Looks at', 'Status', 'Found'])
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map(header => header.textContent)
    ).toEqual(['Overview', 'Correctness, part 1 of 2', 'Correctness, part 2 of 2', 'Standards'])
    expect(cellsOf(screen.getByRole('row', { name: /part 1 of 2/ }))).toEqual([
      'db and test, 2 files',
      'Done in 3 min 10 s',
      '2 found',
    ])
    expect(cellsOf(screen.getByRole('row', { name: /part 2 of 2/ }))).toEqual([
      'src/jobs, 1 file',
      'Running, 5 min 5 s',
      '',
    ])
    expect(cellsOf(screen.getByRole('row', { name: /Standards/ }))).toEqual([
      'Each file on its own',
      'Waiting, 1 of 2 files done',
      '4 found',
    ])
  })

  it('says when the passes start while there are none yet', () => {
    render(<ReviewPasses review={{ ...REVIEW, step: 'reading', passes: [] }} now={NOW} />)

    expect(screen.getByText('The passes start once Soporti has read the pull request.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('leaves out the passes of a run that an update of Soporti interrupted while the review waits to start again', () => {
    render(<ReviewPasses review={{ ...REVIEW, status: 'queued', startedAt: null, restarts: 1 }} now={NOW} />)

    expect(screen.getByText('The passes start once Soporti has read the pull request.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText(/Running/)).not.toBeInTheDocument()
  })
})
