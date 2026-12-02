import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QuestionCard from './QuestionCard.jsx'

const TONE = {
  id: 'q2',
  text: 'What tone does the reply have?',
  answers: [
    { label: 'Friendly', flag: false },
    { label: 'Rude', flag: true },
  ],
}

describe('QuestionCard', () => {
  it('shows the question and what each answer means', () => {
    render(<QuestionCard number={2} question={TONE} onChange={vi.fn()} onDelete={vi.fn()} />)

    expect(screen.getByRole('textbox', { name: 'Question 2' })).toHaveValue('What tone does the reply have?')
    expect(screen.getByRole('textbox', { name: 'Answer 1' })).toHaveValue('Friendly')
    const friendly = screen.getByRole('group', { name: 'What answer 1 means' })
    const rude = screen.getByRole('group', { name: 'What answer 2 means' })
    expect(within(friendly).getByRole('button', { name: 'All good' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(rude).getByRole('button', { name: 'Warn' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /Remove answer/ })).not.toBeInTheDocument()
  })

  it('edits the question text', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()

    render(<QuestionCard number={1} question={{ ...TONE, text: '' }} onChange={onChange} onDelete={vi.fn()} />)
    await user.type(screen.getByRole('textbox', { name: 'Question 1' }), 'T')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ ...TONE, text: 'T' })
  })

  it('renames an answer and decides whether it warns', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()

    render(<QuestionCard number={1} question={TONE} onChange={onChange} onDelete={vi.fn()} />)
    await user.type(screen.getByRole('textbox', { name: 'Answer 1' }), '!')
    expect(onChange).toHaveBeenLastCalledWith({
      ...TONE,
      answers: [{ label: 'Friendly!', flag: false }, TONE.answers[1]],
    })

    await user.click(
      within(screen.getByRole('group', { name: 'What answer 1 means' })).getByRole('button', { name: 'Warn' })
    )
    expect(onChange).toHaveBeenLastCalledWith({
      ...TONE,
      answers: [{ label: 'Friendly', flag: true }, TONE.answers[1]],
    })

    await user.click(
      within(screen.getByRole('group', { name: 'What answer 2 means' })).getByRole('button', { name: 'All good' })
    )
    expect(onChange).toHaveBeenLastCalledWith({ ...TONE, answers: [TONE.answers[0], { label: 'Rude', flag: false }] })
    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it('adds answers and removes them while more than two are left', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    const threeAnswers = { ...TONE, answers: [...TONE.answers, { label: 'Neutral', flag: false }] }

    const { rerender } = render(<QuestionCard number={1} question={TONE} onChange={onChange} onDelete={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Add answer' }))
    expect(onChange).toHaveBeenLastCalledWith({ ...TONE, answers: [...TONE.answers, { label: '', flag: false }] })

    rerender(<QuestionCard number={1} question={threeAnswers} onChange={onChange} onDelete={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Remove answer 1' }))
    expect(onChange).toHaveBeenLastCalledWith({
      ...TONE,
      answers: [TONE.answers[1], { label: 'Neutral', flag: false }],
    })
  })

  it('deletes the question', async () => {
    const onDelete = vi.fn()
    const user = userEvent.setup()

    render(<QuestionCard number={3} question={TONE} onChange={vi.fn()} onDelete={onDelete} />)
    await user.click(screen.getByRole('button', { name: 'Delete question 3' }))

    expect(onDelete).toHaveBeenCalledTimes(1)
  })
})
