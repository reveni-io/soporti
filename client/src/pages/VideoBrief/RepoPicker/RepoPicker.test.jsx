import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RepoPicker from './RepoPicker.jsx'

const REPOS = [
  { fullName: 'acme/shop', description: 'Web app', language: 'TypeScript' },
  { fullName: 'acme/api', description: 'Backend', language: 'Python' },
  { fullName: 'acme/docs', description: null, language: null },
]

describe('RepoPicker', () => {
  it('lists each repo with its description', () => {
    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={[]}
        path=""
        onToggle={vi.fn()}
        onPathChange={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { name: 'Repos to read' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /acme\/shop/ }).closest('label')).toHaveTextContent('acme/shopWeb app')
    expect(screen.getByRole('checkbox', { name: 'acme/docs' })).toBeInTheDocument()
  })

  it('filters the repos by name, description or language', async () => {
    const user = userEvent.setup()
    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={[]}
        path=""
        onToggle={vi.fn()}
        onPathChange={vi.fn()}
      />
    )

    await user.type(screen.getByRole('searchbox', { name: 'Find a repo' }), 'python')

    expect(screen.getByRole('checkbox', { name: /acme\/api/ })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /acme\/shop/ })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /acme\/docs/ })).toBeNull()
  })

  it('says when nothing matches the search', async () => {
    const user = userEvent.setup()
    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={[]}
        path=""
        onToggle={vi.fn()}
        onPathChange={vi.fn()}
      />
    )

    await user.type(screen.getByRole('searchbox', { name: 'Find a repo' }), 'nothing')

    expect(screen.getByText('No repos match.')).toBeInTheDocument()
  })

  it('toggles a repo by its full name', async () => {
    const onToggle = vi.fn()
    const user = userEvent.setup()
    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={[]}
        path=""
        onToggle={onToggle}
        onPathChange={vi.fn()}
      />
    )

    await user.click(screen.getByRole('checkbox', { name: /acme\/docs/ }))

    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith('acme/docs')
  })

  it('shows the selection as removable chips with the count', async () => {
    const onToggle = vi.fn()
    const user = userEvent.setup()
    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={['acme/api']}
        path=""
        onToggle={onToggle}
        onPathChange={vi.fn()}
      />
    )

    expect(screen.getByText('1 of 5')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /acme\/api/ })).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Remove acme/api' }))

    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith('acme/api')
  })

  it('locks the other repos once five are picked', () => {
    const selected = ['a/1', 'a/2', 'a/3', 'a/4', 'acme/shop']

    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={selected}
        path=""
        onToggle={vi.fn()}
        onPathChange={vi.fn()}
      />
    )

    expect(screen.getByRole('checkbox', { name: /acme\/shop/ })).toBeEnabled()
    expect(screen.getByRole('checkbox', { name: /acme\/api/ })).toBeDisabled()
  })

  it('reports the folder as it is typed', async () => {
    const onPathChange = vi.fn()
    const user = userEvent.setup()
    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={[]}
        path="apps/we"
        onToggle={vi.fn()}
        onPathChange={onPathChange}
      />
    )

    expect(screen.getByRole('textbox', { name: 'Folder optional' })).toHaveValue('apps/we')

    await user.type(screen.getByRole('textbox', { name: 'Folder optional' }), 'b')

    expect(onPathChange).toHaveBeenCalledTimes(1)
    expect(onPathChange).toHaveBeenCalledWith('apps/web')
  })

  it('shows why the selection is not valid', () => {
    render(
      <RepoPicker
        repos={REPOS}
        loading={false}
        error={null}
        selected={[]}
        path=""
        selectionError="Pick at least one repo."
        onToggle={vi.fn()}
        onPathChange={vi.fn()}
      />
    )

    expect(screen.getByText('Pick at least one repo.')).toBeInTheDocument()
  })

  it('shows the loading state', () => {
    render(
      <RepoPicker
        repos={[]}
        loading={true}
        error={null}
        selected={[]}
        path=""
        onToggle={vi.fn()}
        onPathChange={vi.fn()}
      />
    )

    expect(screen.getByText('Loading repos...')).toBeInTheDocument()
  })

  it('shows the error when the repos cannot be loaded', () => {
    render(
      <RepoPicker
        repos={[]}
        loading={false}
        error="Failed to fetch repos"
        selected={[]}
        path=""
        onToggle={vi.fn()}
        onPathChange={vi.fn()}
      />
    )

    expect(screen.getByText('Failed to fetch repos')).toBeInTheDocument()
  })
})
