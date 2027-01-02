import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PullRequestAbout from './PullRequestAbout.jsx'

describe('PullRequestAbout', () => {
  it('shows what the pull request changes and its facts', () => {
    render(
      <PullRequestAbout
        pullRequest={{
          summary: 'Saves the scroll of the cart drawer.',
          risk: 'low',
          effort: 2,
          branch: 'cart-scroll',
          ciState: 'completed',
        }}
      />
    )

    expect(screen.getByRole('heading', { level: 2, name: 'What it changes' })).toBeInTheDocument()
    expect(screen.getByText('Saves the scroll of the cart drawer.')).toBeInTheDocument()
    expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual([
      'Merge risk',
      'Effort to review',
      'Branch',
      'Checks',
    ])
    expect(screen.getAllByRole('definition').map(definition => definition.textContent)).toEqual([
      'Low',
      '2 of 5',
      'cart-scroll',
      'Passing',
    ])
  })

  it('leaves out what it does not know, without an empty title', () => {
    const { container, rerender } = render(
      <PullRequestAbout
        pullRequest={{ summary: null, risk: null, effort: null, branch: 'cart-scroll', ciState: null }}
      />
    )

    expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual(['Branch'])

    rerender(
      <PullRequestAbout pullRequest={{ summary: null, risk: null, effort: null, branch: null, ciState: null }} />
    )

    expect(container).toBeEmptyDOMElement()
  })
})
