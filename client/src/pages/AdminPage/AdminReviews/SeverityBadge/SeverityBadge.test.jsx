import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import SeverityBadge from './SeverityBadge.jsx'

describe('SeverityBadge', () => {
  it('stands out more the more severe the finding is, with the severity written in the badge', () => {
    render(
      <>
        <SeverityBadge severity="critical">critical</SeverityBadge>
        <SeverityBadge severity="major">2 major</SeverityBadge>
        <SeverityBadge severity="minor">minor</SeverityBadge>
        <SeverityBadge severity="nit">nit</SeverityBadge>
      </>
    )

    expect(screen.getByText('critical')).toHaveClass('badge', 'badge--critical')
    expect(screen.getByText('2 major')).toHaveClass('badge', 'badge--warning')
    expect(screen.getByText('minor')).toHaveAttribute('class', 'badge')
    expect(screen.getByText('nit')).toHaveAttribute('class', 'badge')
  })
})
