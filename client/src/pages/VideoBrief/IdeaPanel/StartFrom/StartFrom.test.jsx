import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import StartFrom from './StartFrom.jsx'

const PULL_REQUEST_START = 'A pull request'
const STORY_START = 'A story'

describe('StartFrom', () => {
  it('offers a sentence and a pull request, with the selected one pressed', () => {
    render(<StartFrom selected="sentence" isStoryAvailable={false} onSelect={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Start from' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A sentence' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: PULL_REQUEST_START })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: STORY_START })).not.toBeInTheDocument()
  })

  it('offers a story too when a task tool is connected', () => {
    render(<StartFrom selected="story" isStoryAvailable={true} onSelect={vi.fn()} />)

    expect(screen.getAllByRole('button')).toHaveLength(3)
    expect(screen.getByRole('button', { name: STORY_START })).toHaveAttribute('aria-pressed', 'true')
  })

  it('reports the start the person picks', async () => {
    const onSelect = vi.fn()
    const user = userEvent.setup()

    render(<StartFrom selected="sentence" isStoryAvailable={false} onSelect={onSelect} />)

    await user.click(screen.getByRole('button', { name: PULL_REQUEST_START }))

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('pull-request')
  })
})
