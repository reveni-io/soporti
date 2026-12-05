import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import AwardsCard from './AwardsCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('AwardsCard', () => {
  it('lists every award with its anonymous winners and their numbers', () => {
    render(<AwardsCard wrapped={wrappedFixture} tone="cream" />)

    const awards = screen.getAllByRole('listitem')
    expect(awards).toHaveLength(6)
    expect(within(awards[0]).getByText('Most runs')).toBeInTheDocument()
    expect(within(awards[0]).getByText('User 1')).toBeInTheDocument()
    expect(within(awards[0]).getByText('640 runs')).toBeInTheDocument()
    expect(within(awards[3]).getByText('Active on 70 different days')).toBeInTheDocument()
    expect(within(awards[5]).getByText('Users 5 and 2')).toBeInTheDocument()
    expect(within(awards[5]).getByText('3 channels each')).toBeInTheDocument()
    expect(screen.getByText(/Names go in once each person says yes\./)).toBeInTheDocument()
  })

  it('skips an award it has no words for', () => {
    const wrapped = {
      ...wrappedFixture,
      awards: [...wrappedFixture.awards, { award: 'night_owl', winners: [9], value: 3 }],
    }

    render(<AwardsCard wrapped={wrapped} tone="cream" />)

    expect(screen.getAllByRole('listitem')).toHaveLength(6)
    expect(screen.queryByText('User 9')).toBeNull()
  })
})
