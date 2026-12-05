import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import WrappedCard from './WrappedCard.jsx'

describe('WrappedCard', () => {
  it('renders a labelled card in its tone with the content', () => {
    render(
      <WrappedCard tone="orange" label="Pull request reviews" className="reviews-card">
        <p>2,047 PRs</p>
      </WrappedCard>
    )

    const card = screen.getByRole('region', { name: 'Pull request reviews' })
    expect(card).toHaveClass('wrapped-card', 'wrapped-card--orange', 'reviews-card')
    expect(screen.getByText('Pull request reviews', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('2,047 PRs')).toBeInTheDocument()
  })

  it('hides the decoration from assistive technology and leaves it out when there is none', () => {
    const { container, rerender } = render(
      <WrappedCard tone="night" label="Intro" decor={<span className="intro-card__sun" />}>
        <p>Hello</p>
      </WrappedCard>
    )

    expect(container.querySelector('.wrapped-card__decor')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.intro-card__sun')).toBeInTheDocument()

    rerender(
      <WrappedCard tone="night" label="Intro">
        <p>Hello</p>
      </WrappedCard>
    )

    expect(container.querySelector('.wrapped-card__decor')).toBeNull()
  })
})
