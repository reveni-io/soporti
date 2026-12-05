import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import AdminIntegrations from './AdminIntegrations.jsx'

const CONFIGURED_ONLY_GITHUB_AND_SENTRY = { llm: true, github: true, sentry: true }

describe('AdminIntegrations', () => {
  it('lists every integration with its category and description, without filters until the status loads', () => {
    render(
      <MemoryRouter>
        <AdminIntegrations setupStatus={null} />
      </MemoryRouter>
    )

    expect(screen.getAllByRole('listitem')).toHaveLength(14)
    expect(screen.getByRole('heading', { name: 'Sentry' })).toBeInTheDocument()
    expect(screen.getByText('Inspect production errors, issues and alerts.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Filter integrations' })).not.toBeInTheDocument()
    expect(screen.queryByText('Configured')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage Sentry' })).toHaveAttribute('href', '/admin/sentry')
  })

  it('shows each status and offers to set up what is missing', () => {
    render(
      <MemoryRouter>
        <AdminIntegrations setupStatus={CONFIGURED_ONLY_GITHUB_AND_SENTRY} />
      </MemoryRouter>
    )

    const github = screen.getByRole('heading', { name: 'GitHub' }).closest('li')
    const notion = screen.getByRole('heading', { name: 'Notion' }).closest('li')

    expect(within(github).getByText('Configured')).toBeInTheDocument()
    expect(within(github).getByRole('link', { name: 'Manage GitHub' })).toHaveAttribute('href', '/admin/github')
    expect(within(notion).getByText('Not configured')).toBeInTheDocument()
    expect(within(notion).getByRole('link', { name: 'Set up Notion' })).toHaveClass('btn--primary')
  })

  it('filters the catalog by status and counts each filter', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AdminIntegrations setupStatus={CONFIGURED_ONLY_GITHUB_AND_SENTRY} />
      </MemoryRouter>
    )

    const filters = within(screen.getByRole('group', { name: 'Filter integrations' })).getAllByRole('button')
    expect(filters.map(filter => filter.textContent)).toEqual(['All14', 'Configured2', 'Not configured12'])
    expect(filters[0]).toHaveAttribute('aria-pressed', 'true')

    await user.click(filters[1])

    expect(filters[1]).toHaveAttribute('aria-pressed', 'true')
    expect(filters[0]).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual([
      'GitHub',
      'Sentry',
    ])

    await user.click(filters[2])

    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(12)
    expect(screen.queryByRole('heading', { name: 'GitHub' })).not.toBeInTheDocument()
  })

  it('says so when a filter leaves nothing', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <AdminIntegrations setupStatus={{}} />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: /^Configured/ }))

    expect(screen.getByText('No integrations match this filter.')).toBeInTheDocument()
  })
})
