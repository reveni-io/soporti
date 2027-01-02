import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlockPalette from './BlockPalette.jsx'
import { FLOW_AGENT_BLOCK, FLOW_APPROVAL_BLOCK } from '../../../../constants.js'

const APPROVAL_RE = /Ask for a yes/
const SCHEDULE_RE = /Schedule/
const AGENT_RE = /Agent/
const SLACK_MESSAGE_RE = /Slack message/
const TRIAGE_RE = /Triage/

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

  it('says the flow has no room for another block instead of offering them', () => {
    render(<BlockPalette hasStart isBlockFull onAdd={vi.fn()} onClose={vi.fn()} />)

    expect(screen.getByText('A flow can have up to 30 blocks. Delete one to add another.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: AGENT_RE })).not.toBeInTheDocument()
  })

  it('still links a block already there when the flow has no room for another, and says when it has all its lines', async () => {
    const onPick = vi.fn()
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage' }

    const { rerender } = render(
      <BlockPalette isNext hasStart isBlockFull targets={[agent]} onAdd={vi.fn()} onPick={onPick} onClose={vi.fn()} />
    )

    expect(screen.queryByRole('button', { name: SLACK_MESSAGE_RE })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: TRIAGE_RE }))

    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith('b')

    rerender(<BlockPalette isNext hasStart isLineFull targets={[]} onAdd={vi.fn()} onPick={onPick} onClose={vi.fn()} />)

    expect(screen.getByText('A flow can have up to 60 lines. Remove one to draw another.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: SLACK_MESSAGE_RE })).not.toBeInTheDocument()
  })
})
