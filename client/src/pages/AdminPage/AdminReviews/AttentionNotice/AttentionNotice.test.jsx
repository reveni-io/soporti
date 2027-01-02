import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import AttentionNotice from './AttentionNotice.jsx'

const NOW = '2027-01-03T12:00:00Z'
const NO_SEVERITY = { critical: 0, major: 0, minor: 0, nit: 0 }

function pullRequest(fields, attention) {
  return {
    repoFullName: 'acme/shop',
    prNumber: 12,
    state: 'open',
    review: { status: 'done', reason: null },
    attention: {
      noticeAt: '2027-01-03T10:00:00Z',
      findings: 1,
      bySeverity: { ...NO_SEVERITY, major: 1 },
      waitingSince: '2027-01-02T10:00:00Z',
      findingId: 91,
      hasFailed: false,
      ...attention,
    },
    ...fields,
  }
}

describe('AttentionNotice', () => {
  it('says why, links to the finding that waits the most and dismisses the notice of that pull request', async () => {
    const onDismiss = vi.fn()
    const pr = pullRequest()

    render(
      <MemoryRouter>
        <AttentionNotice pr={pr} now={NOW} isSending={false} onRetry={vi.fn()} onDismiss={onDismiss} />
      </MemoryRouter>
    )

    expect(screen.getByText('A major finding has no answer since yesterday')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the finding of acme/shop#12' })).toHaveAttribute(
      'href',
      '/admin/reviews/acme/shop/12?finding=91'
    )
    expect(screen.queryByRole('button', { name: 'Try acme/shop#12 again' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss the notice of acme/shop#12' }))

    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledWith(pr)
  })

  it('says why the review failed and asks for it again, with no finding to see', async () => {
    const onRetry = vi.fn()
    const pr = pullRequest(
      { review: { status: 'failed', reason: 'turn_limit' } },
      { findings: 0, bySeverity: NO_SEVERITY, waitingSince: null, findingId: null, hasFailed: true }
    )

    render(
      <MemoryRouter>
        <AttentionNotice pr={pr} now={NOW} isSending={false} onRetry={onRetry} onDismiss={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText('It ran out of turns')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /See the finding/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Try acme/shop#12 again' }))

    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(onRetry).toHaveBeenCalledWith(pr)
  })

  it('offers no new review of a merged pull request whose review failed', () => {
    const pr = pullRequest(
      { state: 'merged', review: { status: 'failed', reason: 'model_unavailable' } },
      { findings: 0, bySeverity: NO_SEVERITY, waitingSince: null, findingId: null, hasFailed: true }
    )

    render(
      <MemoryRouter>
        <AttentionNotice pr={pr} now={NOW} isSending={false} onRetry={vi.fn()} onDismiss={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText('The model did not answer')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try acme/shop#12 again' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss the notice of acme/shop#12' })).toBeEnabled()
  })

  it('blocks its buttons while another action is on its way', () => {
    const pr = pullRequest()

    render(
      <MemoryRouter>
        <AttentionNotice pr={pr} now={NOW} isSending onRetry={vi.fn()} onDismiss={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('button', { name: 'Dismiss the notice of acme/shop#12' })).toBeDisabled()
  })
})
