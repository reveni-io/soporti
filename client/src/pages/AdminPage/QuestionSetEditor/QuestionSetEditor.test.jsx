import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QuestionSetEditor from './QuestionSetEditor.jsx'

const REFUND = {
  id: 'q1',
  text: 'Does the change alter how money is refunded?',
  answers: [
    { label: 'Yes', flag: true },
    { label: 'No', flag: false },
  ],
}
const TONE = {
  id: 'q2',
  text: 'What tone does the reply have?',
  answers: [
    { label: 'Friendly', flag: false },
    { label: 'Rude', flag: true },
  ],
}
const SET = {
  minConfidence: 0.75,
  timeoutSeconds: 30,
  dailyLimit: 0,
  maxCharacters: 100_000,
  questions: [REFUND, TONE],
}

function editorState(draftSet = SET) {
  return {
    document: { rev: 4, setVersion: 9, data: { set: SET } },
    draft: { set: draftSet },
    restoredFrom: null,
    updateDraft: vi.fn(),
  }
}

function applyLastUpdate(state) {
  return state.updateDraft.mock.calls.at(-1)[0](state.draft)
}

describe('QuestionSetEditor', () => {
  it('lists every question with its answers, and explains how the guard decides', () => {
    render(<QuestionSetEditor project="github" state={editorState()} />)

    expect(screen.getByRole('textbox', { name: 'Question 1' })).toHaveValue(REFUND.text)
    expect(screen.getByRole('textbox', { name: 'Question 2' })).toHaveValue(TONE.text)
    expect(screen.getByText('set version 9')).toBeInTheDocument()
    expect(screen.getByText('It also warns when Jev is less than 75% sure of its answer.')).toBeInTheDocument()
    expect(screen.getByText(/If any question warns, the guard warns/)).toBeInTheDocument()
    expect(screen.getByLabelText('Max characters sent to Jev')).toHaveValue('100000')
  })

  it('adds a yes / no question and a question with its own answers at the end', async () => {
    const state = editorState()
    const user = userEvent.setup()

    render(<QuestionSetEditor project="github" state={state} />)
    await user.click(screen.getByRole('button', { name: 'Yes / No question' }))
    expect(applyLastUpdate(state).set.questions.at(-1)).toMatchObject({
      text: '',
      answers: [
        { label: 'Yes', flag: true },
        { label: 'No', flag: false },
      ],
    })

    await user.click(screen.getByRole('button', { name: 'Question with my own answers' }))
    const questions = applyLastUpdate(state).set.questions
    expect(questions).toHaveLength(3)
    expect(questions[2].answers).toEqual([
      { label: '', flag: false },
      { label: '', flag: false },
    ])
  })

  it('edits and deletes a question in place', async () => {
    const state = editorState()
    const user = userEvent.setup()

    render(<QuestionSetEditor project="github" state={state} />)
    await user.type(screen.getByRole('textbox', { name: 'Question 2' }), '!')
    expect(applyLastUpdate(state).set.questions).toEqual([REFUND, { ...TONE, text: `${TONE.text}!` }])

    await user.click(screen.getByRole('button', { name: 'Delete question 1' }))
    expect(applyLastUpdate(state).set.questions).toEqual([TONE])
  })

  it('moves the not sure level and turns it off', async () => {
    const state = editorState()
    const user = userEvent.setup()

    render(<QuestionSetEditor project="github" state={state} />)
    const slider = screen.getByRole('slider', { name: 'Not sure level' })
    expect(slider).toHaveValue('75')
    fireEvent.change(slider, { target: { value: '80' } })
    expect(applyLastUpdate(state).set.minConfidence).toBe(0.8)

    await user.click(screen.getByRole('checkbox', { name: /Also warn when Jev isn’t sure/ }))
    expect(applyLastUpdate(state).set.minConfidence).toBeNull()
    expect(screen.getByText('set version 9')).toBeInTheDocument()
  })

  it('offers to turn the not sure level on when it is off', async () => {
    const state = editorState({ ...SET, minConfidence: null })
    const user = userEvent.setup()

    render(<QuestionSetEditor project="github" state={state} />)
    expect(screen.queryByRole('slider', { name: 'Not sure level' })).not.toBeInTheDocument()
    expect(screen.queryByText(/less than .* sure of its answer/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /Also warn when Jev isn’t sure/ }))
    expect(applyLastUpdate(state).set.minConfidence).toBe(0.7)
  })

  it('keeps the timeout and limits under the advanced settings', async () => {
    const state = editorState()
    const user = userEvent.setup()

    render(<QuestionSetEditor project="github" state={state} />)
    await user.click(screen.getByText('Advanced settings'))
    await user.type(screen.getByLabelText('Daily limit'), '5')

    expect(applyLastUpdate(state).set.dailyLimit).toBe(5)
  })

  it('shows the version a change publishes on save', () => {
    render(<QuestionSetEditor project="github" state={editorState({ ...SET, questions: [REFUND] })} />)

    expect(screen.getByText('set version 9 → 10 on save')).toBeInTheDocument()
  })

  it('invites to add the first question', () => {
    render(<QuestionSetEditor project="legal" state={editorState({ ...SET, questions: [] })} />)

    expect(screen.getByText('No questions yet. Add the first one.')).toBeInTheDocument()
  })
})
