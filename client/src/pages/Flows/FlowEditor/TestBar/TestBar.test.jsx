import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TestBar from './TestBar.jsx'

const ASK = { id: 21, blockId: 'q', title: 'You say yes' }

describe('TestBar', () => {
  it('tests the flow on the sample ticket, changed or not', async () => {
    const onStart = vi.fn()

    render(<TestBar needsTicket test={null} isBusy={false} error={null} onStart={onStart} />)
    const customer = screen.getByRole('textbox', { name: 'Customer' })
    await userEvent.clear(customer)
    await userEvent.type(customer, 'Marta')
    await userEvent.click(screen.getByRole('button', { name: 'Test flow' }))

    expect(screen.getByText('A test uses sample data and sends nothing.')).toBeInTheDocument()
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith({
      subject: 'My order arrived damaged',
      customer: 'Marta',
      body: 'The box was crushed and the mug inside is broken. Can you send me a new one?',
    })
  })

  it('tests a flow that needs no ticket without a sample', async () => {
    const onStart = vi.fn()

    render(<TestBar needsTicket={false} test={null} isBusy={false} error="Failed." onStart={onStart} />)
    await userEvent.click(screen.getByRole('button', { name: 'Test flow' }))

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('Failed.')).toBeInTheDocument()
    expect(onStart).toHaveBeenCalledWith({})
  })

  it('cannot start another test while one is going', () => {
    const { rerender } = render(
      <TestBar needsTicket={false} test={{ run: { status: 'running' }, ask: null }} isBusy={false} onStart={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Testing…' })).toBeDisabled()

    rerender(
      <TestBar needsTicket={false} test={{ run: { status: 'waiting' }, ask: ASK }} isBusy={false} onStart={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Waiting for you' })).toBeDisabled()
    expect(screen.getByText('Stopped at “You say yes”. Answer on the right to go on.')).toBeInTheDocument()
  })
})
