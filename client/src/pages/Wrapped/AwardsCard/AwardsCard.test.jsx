import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import AwardsCard from './AwardsCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('AwardsCard', () => {
  it('lists every award with the names of its winners and their numbers', () => {
    render(<AwardsCard wrapped={wrappedFixture} tone="cream" />)

    const awards = screen.getAllByRole('listitem')
    expect(awards).toHaveLength(6)
    expect(within(awards[0]).getByText('Most runs')).toBeInTheDocument()
    expect(within(awards[0]).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(awards[0]).getByText('640 runs')).toBeInTheDocument()
    expect(within(awards[3]).getByText('Active on 70 different days')).toBeInTheDocument()
    expect(within(awards[5]).getByText('Margaret Hamilton and Grace Hopper')).toBeInTheDocument()
    expect(within(awards[5]).getByText('3 channels each')).toBeInTheDocument()
    expect(screen.getByText('Shared and automation accounts don’t compete.')).toBeInTheDocument()
  })

  it('skips an award it has no words for', () => {
    const wrapped = {
      ...wrappedFixture,
      awards: [...wrappedFixture.awards, { award: 'night_owl', winners: ['Mary Jackson'], value: 3 }],
    }

    render(<AwardsCard wrapped={wrapped} tone="cream" />)

    expect(screen.getAllByRole('listitem')).toHaveLength(6)
    expect(screen.queryByText('Mary Jackson')).toBeNull()
  })
})
