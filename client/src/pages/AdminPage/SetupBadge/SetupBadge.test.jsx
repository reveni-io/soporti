import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import SetupBadge from './SetupBadge.jsx'

describe('SetupBadge', () => {
  it('says configured in the success style when the section is set up', () => {
    render(<SetupBadge configured />)

    const badge = screen.getByText('Configured')
    expect(badge).toHaveClass('badge--success')
  })

  it('says not configured in the neutral style otherwise', () => {
    render(<SetupBadge configured={false} />)

    const badge = screen.getByText('Not configured')
    expect(badge).toHaveClass('badge')
    expect(badge).not.toHaveClass('badge--success')
  })
})
