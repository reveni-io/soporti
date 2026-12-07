import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SourcesField from './SourcesField.jsx'

const INTEGRATIONS = [{ id: 'notion', name: 'Notion', connected: true }]
const REPOS = { repos: [], loading: false, error: null }

describe('SourcesField', () => {
  it('names each selected source and removes one', async () => {
    const onToggleSource = vi.fn()
    render(
      <SourcesField
        sources={['reveni-io/soporti', 'integration:notion']}
        profile="tech"
        onToggleSource={onToggleSource}
        onSelectProfile={vi.fn()}
        integrations={INTEGRATIONS}
        repos={REPOS}
      />
    )

    const chips = within(screen.getByRole('list', { name: 'Selected sources' })).getAllByRole('listitem')
    expect(chips.map(chip => chip.textContent)).toEqual(['soporti', 'Notion'])

    await userEvent.click(screen.getByRole('button', { name: 'Remove Notion' }))

    expect(onToggleSource).toHaveBeenCalledTimes(1)
    expect(onToggleSource).toHaveBeenCalledWith('integration:notion')
  })

  it('only names the selected sources when it is read-only', () => {
    render(
      <SourcesField sources={['reveni-io/soporti', 'integration:notion']} integrations={INTEGRATIONS} isReadOnly />
    )

    const chips = within(screen.getByRole('list', { name: 'Selected sources' })).getAllByRole('listitem')
    expect(chips.map(chip => chip.textContent)).toEqual(['soporti', 'Notion'])
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('explains yolo and asks for a source when none is selected', () => {
    const { rerender } = render(
      <SourcesField
        sources={['yolo']}
        profile="tech"
        onToggleSource={vi.fn()}
        onSelectProfile={vi.fn()}
        integrations={[]}
        repos={REPOS}
      />
    )
    expect(screen.getByText('YOLO · the agent picks')).toBeInTheDocument()

    rerender(
      <SourcesField
        sources={[]}
        profile="tech"
        onToggleSource={vi.fn()}
        onSelectProfile={vi.fn()}
        integrations={[]}
        repos={REPOS}
      />
    )
    expect(screen.getByText('Pick at least one source, or YOLO to let the agent choose.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a source' })).toBeInTheDocument()
  })

  it('opens the source picker and closes it when done', async () => {
    render(
      <SourcesField
        sources={['yolo']}
        profile="tech"
        onToggleSource={vi.fn()}
        onSelectProfile={vi.fn()}
        integrations={[]}
        repos={REPOS}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Change sources' }))
    expect(screen.getByRole('dialog', { name: 'Answer with' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog', { name: 'Answer with' })).not.toBeInTheDocument()
  })
})
