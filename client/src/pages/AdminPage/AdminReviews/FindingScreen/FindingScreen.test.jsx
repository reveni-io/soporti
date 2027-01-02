import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FindingScreen from './FindingScreen.jsx'

const FINDING = {
  id: 7,
  severity: 'major',
  category: 'bug',
  path: 'src/cart/CartDrawer.jsx',
  line: 88,
  title: 'The scroll is restored before the list has rendered',
  body: 'The drawer reads the height while the items are still loading.',
  state: 'unanswered',
  postedAt: new Date(2027, 0, 1, 10, 13),
  checks: [],
  replies: [],
  githubCommentId: null,
}

describe('FindingScreen', () => {
  it('shows a finding on its own screen, with its place among the others, and takes the focus to its title', () => {
    render(
      <FindingScreen
        finding={FINDING}
        position={1}
        total={4}
        pullRequest={{ repoFullName: 'acme/shop', prNumber: 1284 }}
        now={new Date(2027, 0, 2, 12)}
        onBack={vi.fn()}
      />
    )

    const title = screen.getByRole('heading', { level: 1, name: FINDING.title })

    expect(screen.getByRole('article', { name: FINDING.title })).toBeInTheDocument()
    expect(screen.getByText('Finding 1 of 4')).toBeInTheDocument()
    expect(screen.getByText('major')).toHaveClass('badge--warning')
    expect(screen.getByText('No answer')).toBeInTheDocument()
    expect(screen.getByText('src/cart/CartDrawer.jsx:88')).toBeInTheDocument()
    expect(screen.getByText('Bug')).toBeInTheDocument()
    expect(screen.getByText(FINDING.body)).toBeInTheDocument()
    expect(title).toHaveFocus()
  })

  it('goes back to the pull request from its back button', async () => {
    const onBack = vi.fn()

    render(
      <FindingScreen
        finding={FINDING}
        position={2}
        total={4}
        pullRequest={{ repoFullName: 'acme/shop', prNumber: 1284 }}
        now={new Date(2027, 0, 2, 12)}
        onBack={onBack}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Back to acme/shop#1284' }))

    expect(onBack).toHaveBeenCalledTimes(1)
  })
})
