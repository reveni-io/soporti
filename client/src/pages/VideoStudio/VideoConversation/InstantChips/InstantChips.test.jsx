import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import InstantChips from './InstantChips.jsx'

const INSTANTS = [
  { version: 2, second: 4.5, scene: { id: 'hook', title: 'Hook' } },
  { version: 2, second: 22, scene: null },
]

describe('InstantChips', () => {
  it('shows each instant with its scene when it has one', () => {
    render(<InstantChips instants={INSTANTS} label="Instants this message comments on" />)

    const items = within(screen.getByRole('list', { name: 'Instants this message comments on' })).getAllByRole(
      'listitem'
    )

    expect(items.map(item => item.textContent)).toEqual(['0:04Hook', '0:22'])
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('removes an instant when it can', async () => {
    const onRemove = vi.fn()
    const user = userEvent.setup()

    render(<InstantChips instants={INSTANTS} label="Instants in this message" onRemove={onRemove} />)

    await user.click(screen.getByRole('button', { name: 'Remove the instant at 0:22 of version 2' }))

    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledWith(INSTANTS[1])
  })
})
