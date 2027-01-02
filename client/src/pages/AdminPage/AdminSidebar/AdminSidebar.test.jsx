import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { findSection } from '../navigation.js'
import AdminSidebar from './AdminSidebar.jsx'

const ADMIN = { email: 'boss@x.io', name: 'Ada Lovelace', role: 'admin' }

describe('AdminSidebar', () => {
  it('groups the sections and keeps the integrations behind one entry with its count', () => {
    render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={{ github: true, sentry: true, slack: true }}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Integrations 3/15' })).toHaveAttribute('href', '/admin/integrations')
    expect(screen.getByRole('button', { name: 'Workspace' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Assistant' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Observability' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Langfuse' })).toHaveAttribute('href', '/admin/langfuse')
    expect(screen.queryByRole('link', { name: 'Sentry' })).not.toBeInTheDocument()
  })

  it('leaves the count out until the setup status loads', () => {
    render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Integrations' })).toBeInTheDocument()
  })

  it('tells how many pull requests need attention next to PR reviews, and nothing when none or not known yet', () => {
    const { rerender } = render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          attentionCount={3}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'PR reviews 3 pull requests need attention' })).toHaveAttribute(
      'href',
      '/admin/reviews'
    )

    rerender(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          attentionCount={1}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'PR reviews 1 pull request needs attention' })).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          attentionCount={0}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'PR reviews' })).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          attentionCount={null}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'PR reviews' })).toBeInTheDocument()
  })

  it('highlights the integrations entry while an integration is open, without calling it the current page', () => {
    render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/sentry')}
          setupStatus={null}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    const integrations = screen.getByRole('link', { name: 'Integrations' })
    expect(integrations).toHaveClass('admin-sidebar__link--active')
    expect(integrations).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveClass('admin-sidebar__link--active')
  })

  it('collapses a group and opens it again', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Assistant' }))

    expect(screen.getByRole('button', { name: 'Assistant' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'LLM' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Assistant' }))

    expect(screen.getByRole('link', { name: 'LLM' })).toBeInTheDocument()
  })

  it('searches every section, integrations included, and clears the search after a pick', async () => {
    const onNavigate = vi.fn()
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          isOpen={false}
          onNavigate={onNavigate}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    await user.type(screen.getByRole('searchbox', { name: 'Search settings' }), 'monitor')

    expect(screen.getByRole('link', { name: 'Sentry Monitoring' })).toHaveAttribute('href', '/admin/sentry')
    expect(screen.getByRole('link', { name: 'Better Stack Monitoring' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Sentry Monitoring' }))

    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('searchbox', { name: 'Search settings' })).toHaveValue('')
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
  })

  it('says when nothing matches and clears the search with escape', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    await user.type(screen.getByRole('searchbox', { name: 'Search settings' }), 'zzz')

    expect(screen.getByText('No settings match.')).toBeInTheDocument()

    await user.keyboard('{Escape}')

    expect(screen.getByRole('searchbox', { name: 'Search settings' })).toHaveValue('')
    expect(screen.queryByText('No settings match.')).not.toBeInTheDocument()
  })

  it('shows who is signed in and logs out', async () => {
    const onLogout = vi.fn()
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AdminSidebar
          user={ADMIN}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          isOpen
          onNavigate={vi.fn()}
          onLogout={onLogout}
        />
      </MemoryRouter>
    )

    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('boss@x.io')).toBeInTheDocument()
    expect(screen.getByRole('complementary')).toHaveClass('admin-sidebar--open')

    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('falls back to the email and the role when the admin has no name', () => {
    render(
      <MemoryRouter>
        <AdminSidebar
          user={{ email: 'boss@x.io', role: 'admin' }}
          currentSection={findSection('/admin/stats')}
          setupStatus={null}
          isOpen={false}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByText('boss@x.io')).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(screen.getByRole('complementary')).not.toHaveClass('admin-sidebar--open')
  })
})
