import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { REVIEWED_PR_SEARCH_MAX_LENGTH } from '../../../../constants.js'
import ReviewFilters from './ReviewFilters.jsx'

const REPOS = ['acme/api', 'acme/shop']

describe('ReviewFilters', () => {
  it('shows the search and the repository picked', () => {
    render(
      <ReviewFilters
        search="#1284"
        repo="acme/shop"
        repos={REPOS}
        severity="major"
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onSelectSeverity={vi.fn()}
      />
    )

    const repository = screen.getByRole('combobox', { name: 'Repository' })

    expect(screen.getByRole('searchbox', { name: 'Search pull requests' })).toHaveValue('#1284')
    expect(screen.getByRole('searchbox', { name: 'Search pull requests' })).toHaveAttribute(
      'maxlength',
      String(REVIEWED_PR_SEARCH_MAX_LENGTH)
    )
    expect(repository).toHaveValue('acme/shop')
    expect(
      within(repository)
        .getAllByRole('option')
        .map(option => option.textContent)
    ).toEqual(['All repositories', 'acme/api', 'acme/shop'])
    expect(screen.getByRole('combobox', { name: 'Severity' })).toHaveValue('major')
  })

  it('reports what is typed in the search', async () => {
    const onSearch = vi.fn()

    render(
      <ReviewFilters
        search=""
        repo=""
        repos={REPOS}
        severity=""
        onSearch={onSearch}
        onSelectRepo={vi.fn()}
        onSelectSeverity={vi.fn()}
      />
    )

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search pull requests' }), '#')

    expect(onSearch).toHaveBeenCalledTimes(1)
    expect(onSearch).toHaveBeenCalledWith('#')
  })

  it('reports the repository picked, and no repository for all of them', async () => {
    const onSelectRepo = vi.fn()

    render(
      <ReviewFilters
        search=""
        repo="acme/shop"
        repos={REPOS}
        severity=""
        onSearch={vi.fn()}
        onSelectRepo={onSelectRepo}
        onSelectSeverity={vi.fn()}
      />
    )

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Repository' }), 'acme/api')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Repository' }), 'All repositories')

    expect(onSelectRepo).toHaveBeenCalledTimes(2)
    expect(onSelectRepo.mock.calls).toEqual([['acme/api'], ['']])
  })

  it('offers to keep only the pull requests with a critical or a major finding, and reports the one picked', async () => {
    const onSelectSeverity = vi.fn()

    render(
      <ReviewFilters
        search=""
        repo=""
        repos={REPOS}
        severity=""
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onSelectSeverity={onSelectSeverity}
      />
    )

    const severity = screen.getByRole('combobox', { name: 'Severity' })

    expect(
      within(severity)
        .getAllByRole('option')
        .map(option => option.textContent)
    ).toEqual(['Any severity', 'With critical', 'With major'])

    await userEvent.selectOptions(severity, 'With critical')
    await userEvent.selectOptions(severity, 'Any severity')

    expect(onSelectSeverity).toHaveBeenCalledTimes(2)
    expect(onSelectSeverity.mock.calls).toEqual([['critical'], ['']])
  })
})
