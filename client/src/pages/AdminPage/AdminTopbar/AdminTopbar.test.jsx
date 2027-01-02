import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, generatePath } from 'react-router-dom'
import { ROUTES } from '../../../router/constants.js'
import { findSection } from '../navigation.js'
import AdminTopbar from './AdminTopbar.jsx'

const REVIEW_ID = '40'
const REVIEW_NAME = 'acme/shop#1284'

describe('AdminTopbar', () => {
  it('shows where a grouped section sits', () => {
    render(
      <MemoryRouter>
        <AdminTopbar section={findSection('/admin/users')} onOpenMenu={vi.fn()} />
      </MemoryRouter>
    )

    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getAllByRole('listitem')
    expect(crumbs.map(crumb => crumb.textContent)).toEqual(['Admin', 'Workspace', 'Users'])
    expect(crumbs[2]).toHaveAttribute('aria-current', 'page')
  })

  it('links a page inside a section back to the section and names the page', () => {
    render(
      <MemoryRouter>
        <AdminTopbar
          section={findSection(generatePath(ROUTES.ADMIN_REVIEW, { reviewId: REVIEW_ID }))}
          subpageLabel={REVIEW_NAME}
          onOpenMenu={vi.fn()}
        />
      </MemoryRouter>
    )

    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getAllByRole('listitem')

    expect(crumbs.map(crumb => crumb.textContent)).toEqual(['Admin', 'PR reviews', REVIEW_NAME])
    expect(screen.getByRole('link', { name: 'PR reviews' })).toHaveAttribute('href', ROUTES.ADMIN_REVIEWS)
    expect(crumbs[2]).toHaveAttribute('aria-current', 'page')
  })

  it('links an integration back to the catalog', () => {
    render(
      <MemoryRouter>
        <AdminTopbar section={findSection('/admin/sentry')} onOpenMenu={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Integrations' })).toHaveAttribute('href', ROUTES.ADMIN_INTEGRATIONS)
    expect(screen.getByText('Sentry')).toHaveAttribute('aria-current', 'page')
  })

  it('opens the menu, goes back to the chat and switches the theme', async () => {
    const onOpenMenu = vi.fn()
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AdminTopbar section={findSection('/admin/stats')} onOpenMenu={onOpenMenu} />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Open menu' }))

    expect(onOpenMenu).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Go to chat' })).toHaveAttribute('href', ROUTES.CHAT)
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeInTheDocument()
  })
})
