import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TestBar from './TestBar.jsx'

describe('TestBar', () => {
  it('tests the flow on the sample ticket, changed or not', async () => {
    const onStart = vi.fn()

    render(<TestBar startType="zendesk_tickets" test={null} isBusy={false} error={null} onStart={onStart} />)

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

  it('asks for a sample email when the flow starts from Gmail', () => {
    render(<TestBar startType="gmail_emails" test={null} isBusy={false} error={null} onStart={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Sample email' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'From' })).toHaveValue('Alex Kim')
  })

  it('tests a flow that needs no ticket without a sample', async () => {
    const onStart = vi.fn()

    render(<TestBar startType="schedule" test={null} isBusy={false} error="Failed." onStart={onStart} />)

    await userEvent.click(screen.getByRole('button', { name: 'Test flow' }))

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('Failed.')).toBeInTheDocument()
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith({})
  })

  it('cannot start another test while one is going', () => {
    const { rerender } = render(
      <TestBar startType="schedule" test={{ run: { status: 'running' }, ask: null }} isBusy={false} onStart={vi.fn()} />
    )

    expect(screen.getByRole('button', { name: 'Testing…' })).toBeDisabled()

    rerender(
      <TestBar
        startType="schedule"
        test={{ run: { status: 'waiting' }, ask: { id: 21, blockId: 'q', title: 'You say yes' } }}
        isBusy={false}
        onStart={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Waiting for you' })).toBeDisabled()
    expect(screen.getByText('Stopped at “You say yes”. Answer on the right to go on.')).toBeInTheDocument()
  })
})
