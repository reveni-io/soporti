import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_RUN_DONE,
  FLOW_RUN_RUNNING,
  FLOW_RUN_WAITING,
  FLOW_SCHEDULE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../constants.js'
import TestBar from './TestBar.jsx'

describe('TestBar', () => {
  it('tests the flow on the sample ticket, changed or not', async () => {
    const onStart = vi.fn()

    render(<TestBar startType={FLOW_ZENDESK_TICKETS_BLOCK} test={null} isBusy={false} error={null} onStart={onStart} />)

    const customer = screen.getByRole('textbox', { name: 'Customer' })

    expect(screen.queryByRole('button', { name: 'Stop the test' })).toBeNull()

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
    render(<TestBar startType={FLOW_GMAIL_EMAILS_BLOCK} test={null} isBusy={false} error={null} onStart={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Sample email' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'From' })).toHaveValue('Alex Kim')
  })

  it('tests a flow that needs no ticket without a sample', async () => {
    const onStart = vi.fn()

    render(<TestBar startType={FLOW_SCHEDULE_BLOCK} test={null} isBusy={false} error="Failed." onStart={onStart} />)

    await userEvent.click(screen.getByRole('button', { name: 'Test flow' }))

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('Failed.')).toBeInTheDocument()
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith({})
  })

  it('keeps the focus on the button when a test starts and when it ends', async () => {
    const onStart = vi.fn()
    const onStop = vi.fn()

    const { rerender } = render(
      <TestBar startType={FLOW_SCHEDULE_BLOCK} test={null} isBusy={false} onStart={onStart} onStop={onStop} />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Test flow' }))

    rerender(
      <TestBar
        startType={FLOW_SCHEDULE_BLOCK}
        test={{ run: { status: FLOW_RUN_RUNNING }, ask: null }}
        isBusy={false}
        onStart={onStart}
        onStop={onStop}
      />
    )

    expect(screen.getByRole('button', { name: 'Stop the test' })).toHaveFocus()

    rerender(
      <TestBar
        startType={FLOW_SCHEDULE_BLOCK}
        test={{ run: { status: FLOW_RUN_DONE }, ask: null }}
        isBusy={false}
        onStart={onStart}
        onStop={onStop}
      />
    )

    expect(screen.getByRole('button', { name: 'Test flow' })).toHaveFocus()
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith({})
    expect(onStop).not.toHaveBeenCalled()
  })

  it('offers to stop the test while one is going, running or waiting for an answer, instead of starting another', async () => {
    const onStart = vi.fn()
    const onStop = vi.fn()

    const { rerender } = render(
      <TestBar
        startType={FLOW_SCHEDULE_BLOCK}
        test={{ run: { status: FLOW_RUN_RUNNING }, ask: null }}
        isBusy={false}
        onStart={onStart}
        onStop={onStop}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Stop the test' }))

    expect(screen.queryByRole('button', { name: 'Test flow' })).toBeNull()
    expect(screen.getByText('Testing…')).toBeInTheDocument()
    expect(onStop).toHaveBeenCalledTimes(1)
    expect(onStop).toHaveBeenCalledWith()

    rerender(
      <TestBar
        startType={FLOW_SCHEDULE_BLOCK}
        test={{ run: { status: FLOW_RUN_WAITING }, ask: { id: 21, blockId: 'q', title: 'You say yes' } }}
        isBusy
        onStart={onStart}
        onStop={onStop}
      />
    )

    expect(screen.getByRole('button', { name: 'Stop the test' })).toBeDisabled()
    expect(screen.getByText('Waiting at “You say yes”. Answer on the right to go on.')).toBeInTheDocument()
    expect(onStart).not.toHaveBeenCalled()
  })
})
