import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import SidebarWrapped from './SidebarWrapped.jsx'

describe('SidebarWrapped', () => {
  it('links to the wrapped and closes the drawer on the way', async () => {
    const onNavigate = vi.fn()
    render(<SidebarWrapped year={2031} onNavigate={onNavigate} />, { wrapper: MemoryRouter })

    const link = screen.getByRole('link', { name: /Your year with Soporti/ })
    expect(link).toHaveAttribute('href', '/wrapped')
    expect(screen.getByText('New · Soporti Wrapped 2031')).toBeInTheDocument()

    await userEvent.click(link)

    expect(onNavigate).toHaveBeenCalledTimes(1)
  })
})
