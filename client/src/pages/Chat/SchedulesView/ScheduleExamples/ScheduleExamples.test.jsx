import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ScheduleExamples from './ScheduleExamples.jsx'

describe('ScheduleExamples', () => {
  it('shows each example with its cadence and hands back the one that was picked', async () => {
    const onPick = vi.fn()
    render(<ScheduleExamples onPick={onPick} />)

    const example = screen.getByRole('button', { name: /Failed payments digest/ })
    expect(example).toHaveTextContent('Daily at 09:00')
    expect(example).not.toHaveAttribute('aria-pressed')

    await userEvent.click(example)

    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'failed-payments', frequency: 'daily' }))
  })

  it('marks the example whose question is in use', () => {
    render(<ScheduleExamples onPick={vi.fn()} selectedQuestion="Something else" />)

    expect(screen.getByRole('button', { name: /Monthly churn report/ })).toHaveAttribute('aria-pressed', 'false')
  })
})
