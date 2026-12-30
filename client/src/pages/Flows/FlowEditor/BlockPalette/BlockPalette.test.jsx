import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlockPalette from './BlockPalette.jsx'

describe('BlockPalette', () => {
  it('adds the block picked and closes', async () => {
    const onAdd = vi.fn()
    const onClose = vi.fn()

    render(<BlockPalette hasStart={false} onAdd={onAdd} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: /Ask for a yes/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.getByRole('dialog', { name: 'Add block' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Waits' })).toBeInTheDocument()
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onAdd).toHaveBeenCalledWith('approval')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledWith()
  })

  it('does not offer a second start when the flow has one', () => {
    render(<BlockPalette hasStart onAdd={vi.fn()} onClose={vi.fn()} />)

    expect(screen.getByText('Starts: this flow already has one')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Schedule/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Agent/ })).toBeEnabled()
  })
})
