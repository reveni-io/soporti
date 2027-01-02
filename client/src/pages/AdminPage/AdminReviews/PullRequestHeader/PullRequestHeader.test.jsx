import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PullRequestHeader from './PullRequestHeader.jsx'

const PULL_REQUEST = {
  repoFullName: 'acme/shop',
  prNumber: 1284,
  title: 'Cart drawer: keep the scroll when an item is removed',
  changedFiles: 14,
  additions: 312,
  deletions: 96,
}

describe('PullRequestHeader', () => {
  it('shows the title, whether it is open, where it is, its size and the way to GitHub', () => {
    render(<PullRequestHeader pullRequest={PULL_REQUEST} state="open" />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Cart drawer: keep the scroll when an item is removed' })
    ).toBeInTheDocument()
    expect(screen.getByText('Open')).toHaveClass('badge--success')
    expect(screen.getByText('acme/shop#1284')).toBeInTheDocument()
    expect(screen.getByText('14 files, +312 −96')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/pull/1284'
    )
  })

  it('puts the actions it is given after the way to GitHub', () => {
    render(
      <PullRequestHeader pullRequest={PULL_REQUEST} state="open">
        <button type="button">Cancel review</button>
      </PullRequestHeader>
    )

    const link = screen.getByRole('link', { name: 'Open on GitHub' })
    const button = screen.getByRole('button', { name: 'Cancel review' })

    expect(link.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says a pull request was merged or closed, and shows no state when it was not given one', () => {
    const { rerender } = render(<PullRequestHeader pullRequest={PULL_REQUEST} state="merged" />)

    expect(screen.getByText('Merged')).toHaveClass('badge')

    rerender(<PullRequestHeader pullRequest={PULL_REQUEST} state="closed" />)

    expect(screen.getByText('Closed')).toHaveClass('badge')

    rerender(<PullRequestHeader pullRequest={PULL_REQUEST} />)

    expect(screen.queryByText('Closed')).not.toBeInTheDocument()
    expect(screen.queryByText('Open')).not.toBeInTheDocument()
  })

  it('names the pull request by where it is when it has no title, and leaves out a size it does not know', () => {
    render(<PullRequestHeader pullRequest={{ repoFullName: 'acme/shop', prNumber: 1284, title: null }} state="open" />)

    expect(screen.getByRole('heading', { level: 1, name: 'acme/shop#1284' })).toBeInTheDocument()
    expect(screen.queryByText(/files?/)).not.toBeInTheDocument()
  })
})
