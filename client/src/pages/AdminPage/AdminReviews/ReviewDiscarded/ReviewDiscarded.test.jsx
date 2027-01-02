import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewDiscarded from './ReviewDiscarded.jsx'

const FINDING = { path: 'src/cart/CartDrawer.jsx', lens: 'correctness' }

function rowsOf(table) {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map(row => {
      const cells = [...within(row).getAllByRole('rowheader'), ...within(row).getAllByRole('cell')]

      return cells.map(cell => cell.textContent)
    })
}

describe('ReviewDiscarded', () => {
  it('lists what the checks discarded, why, and how many of them voted for it', () => {
    const discarded = [
      {
        ...FINDING,
        id: 1,
        title: 'The list items have no key',
        line: 61,
        reason: 'rejected',
        explanation: 'The key is set in CartItem, two lines below.',
        inFavour: 0,
        voters: 3,
      },
      { ...FINDING, id: 2, title: 'Closing has no test', line: null, reason: 'no_majority', inFavour: 1, voters: 2 },
      {
        ...FINDING,
        id: 3,
        title: 'Same as above',
        line: 70,
        lens: 'standards',
        reason: 'duplicate',
        inFavour: 0,
        voters: 2,
      },
    ]

    render(<ReviewDiscarded result={{ discarded, unchecked: [] }} />)

    const table = screen.getByRole('table', { name: 'Discarded before posting' })

    expect(
      within(table)
        .getAllByRole('columnheader')
        .map(header => header.textContent)
    ).toEqual(['Finding', 'Why it was discarded', 'In favour'])
    expect(rowsOf(table)).toEqual([
      [
        'The list items have no keysrc/cart/CartDrawer.jsx:61Correctness',
        'The key is set in CartItem, two lines below.',
        '0 of 3 in favour',
      ],
      [
        'Closing has no testsrc/cart/CartDrawer.jsxCorrectness',
        'No majority of the checks backed it.',
        '1 of 2 in favour',
      ],
      [
        'Same as abovesrc/cart/CartDrawer.jsx:70Standards',
        'It repeats another finding of this review.',
        '0 of 2 in favour',
      ],
    ])
    expect(screen.queryByRole('table', { name: 'Not checked' })).not.toBeInTheDocument()
  })

  it('says no check answered for a finding without votes, with nothing in favour after it', () => {
    const discarded = [{ ...FINDING, id: 5, title: 'A', line: 1, reason: 'no_majority', inFavour: 0, voters: 0 }]

    render(<ReviewDiscarded result={{ discarded, unchecked: [] }} />)

    expect(screen.getByRole('row', { name: /^A/ })).toHaveTextContent(/No check answered$/)
  })

  it('lists the findings left unchecked apart, with their severity', () => {
    const unchecked = [{ ...FINDING, id: 4, title: 'A slow query', line: 12, severity: 'minor' }]

    render(<ReviewDiscarded result={{ discarded: [], unchecked }} />)

    expect(rowsOf(screen.getByRole('table', { name: 'Not checked' }))).toEqual([
      ['A slow querysrc/cart/CartDrawer.jsx:12Correctness', 'minor'],
    ])
    expect(screen.queryByRole('table', { name: 'Discarded before posting' })).not.toBeInTheDocument()
  })

  it('shows no empty table when nothing was discarded or left unchecked', () => {
    const { container } = render(<ReviewDiscarded result={{ discarded: [], unchecked: [] }} />)

    expect(container).toBeEmptyDOMElement()
  })
})
