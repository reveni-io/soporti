import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, generatePath } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import PullRequestLink from './PullRequestLink.jsx'

const PULL_REQUEST = { repoFullName: 'acme/shop', prNumber: 1284 }

describe('PullRequestLink', () => {
  it('opens the page of the review when there is one to follow', () => {
    render(
      <MemoryRouter>
        <PullRequestLink pullRequest={PULL_REQUEST} reviewId={40} className="title">
          Refund the shipping cost
        </PullRequestLink>
      </MemoryRouter>
    )

    const link = screen.getByRole('link', { name: 'Refund the shipping cost' })

    expect(link).toHaveAttribute('href', generatePath(ROUTES.ADMIN_REVIEW, { reviewId: '40' }))
    expect(link).not.toHaveAttribute('target')
    expect(link).toHaveClass('title')
  })

  it('opens the pull request on GitHub in a new tab otherwise', () => {
    render(
      <MemoryRouter>
        <PullRequestLink pullRequest={PULL_REQUEST} reviewId={null} className="title">
          Refund the shipping cost
        </PullRequestLink>
      </MemoryRouter>
    )

    const link = screen.getByRole('link', { name: 'Refund the shipping cost' })

    expect(link).toHaveAttribute('href', 'https://github.com/acme/shop/pull/1284')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  })
})
