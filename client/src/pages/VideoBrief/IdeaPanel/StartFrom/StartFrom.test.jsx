import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import StartFrom from './StartFrom.jsx'

const PULL_REQUEST_START = 'A pull request'

describe('StartFrom', () => {
  it('offers a sentence and a pull request, with the selected one pressed', () => {
    render(<StartFrom selected="sentence" onSelect={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Start from' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A sentence' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: PULL_REQUEST_START })).toHaveAttribute('aria-pressed', 'false')
  })

  it('reports the start the person picks', async () => {
    const onSelect = vi.fn()
    const user = userEvent.setup()

    render(<StartFrom selected="sentence" onSelect={onSelect} />)

    await user.click(screen.getByRole('button', { name: PULL_REQUEST_START }))

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('pull-request')
  })
})
