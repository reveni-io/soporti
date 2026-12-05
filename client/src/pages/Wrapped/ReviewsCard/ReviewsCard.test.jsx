import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewsCard from './ReviewsCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('ReviewsCard', () => {
  it('counts the reviewed PRs and ranks the busiest repos', () => {
    render(<ReviewsCard wrapped={wrappedFixture} tone="orange" />)

    expect(screen.getByText('380', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('PRs reviewed across 7 repos. A new review on every push.')).toBeInTheDocument()
    const rows = within(screen.getByRole('list', { name: 'PRs reviewed by repo' })).getAllByRole('listitem')
    expect(rows.map(row => row.querySelector('.bar-list__name').textContent)).toEqual([
      'api',
      'storefront',
      'ui-kit',
      'docs',
      'mobile-app',
    ])
    expect(screen.getByText('api alone holds 42% of the reviewed PRs.')).toBeInTheDocument()
  })

  it('tells the most reviewed PR and the fastest newcomer', () => {
    render(<ReviewsCard wrapped={wrappedFixture} tone="orange" />)

    expect(screen.getByText('Most reviewed')).toBeInTheDocument()
    expect(screen.getByText('api#512')).toBeInTheDocument()
    expect(screen.getByText(/got 14 reviews, the most of any PR\. api averages about 3 per PR\./)).toBeInTheDocument()
    expect(screen.getByText(/had 12 PRs reviewed in its first 5 days\./)).toBeInTheDocument()
  })
})
