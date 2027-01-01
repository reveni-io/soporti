import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlockPalette from './BlockPalette.jsx'
import { FLOW_APPROVAL_BLOCK } from '../../../../constants.js'

const APPROVAL_RE = /Ask for a yes/
const SCHEDULE_RE = /Schedule/
const AGENT_RE = /Agent/

describe('BlockPalette', () => {
  it('hands back the block picked, and asks to be closed when Close is pressed', async () => {
    const onAdd = vi.fn()
    const onClose = vi.fn()

    render(<BlockPalette hasStart={false} onAdd={onAdd} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: APPROVAL_RE }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onAdd).toHaveBeenCalledWith(FLOW_APPROVAL_BLOCK)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledWith()
  })

  it('does not offer a second start when the flow has one', () => {
    render(<BlockPalette hasStart onAdd={vi.fn()} onClose={vi.fn()} />)

    expect(screen.getByText('Starts: this flow already has one')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: SCHEDULE_RE })).toBeDisabled()
    expect(screen.getByRole('button', { name: AGENT_RE })).toBeEnabled()
  })
})
