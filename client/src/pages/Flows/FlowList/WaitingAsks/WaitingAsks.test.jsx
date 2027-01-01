import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { flowAskPath } from '../../block-catalog.js'
import WaitingAsks from './WaitingAsks.jsx'
import { FLOW_ASK_APPROVAL, FLOW_ASK_QUESTION } from '../../../../constants.js'

const CREATED_AT = '2026-12-18T17:20:00.000Z'

describe('WaitingAsks', () => {
  it('lists everything that waits for you', () => {
    const approval = {
      id: 5,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'We will delete your data.',
      isEditable: true,
      flowName: 'Legal',
      createdAt: CREATED_AT,
    }
    const question = {
      id: 6,
      kind: FLOW_ASK_QUESTION,
      title: 'Ask',
      text: 'Do we refund?',
      flowName: 'Refunds',
      createdAt: CREATED_AT,
    }

    render(
      <MemoryRouter>
        <WaitingAsks asks={[approval, question]} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Waiting for you' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Send this reply?' })).toHaveAttribute('href', flowAskPath(5))
    expect(screen.getByRole('link', { name: 'Do we refund?' })).toHaveAttribute('href', flowAskPath(6))
  })

  it('shows why the list could not load, and nothing when nothing waits', () => {
    const { rerender } = render(
      <MemoryRouter>
        <WaitingAsks asks={[]} error="Failed to load what waits for you" token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText('Failed to load what waits for you')).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <WaitingAsks asks={[]} error={null} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.queryByRole('region', { name: 'Waiting for you' })).toBeNull()
    expect(screen.queryByText('Failed to load what waits for you')).toBeNull()
  })
})
