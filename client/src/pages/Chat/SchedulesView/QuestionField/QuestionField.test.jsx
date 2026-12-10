import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QuestionField from './QuestionField.jsx'

function ControlledField({ initial = '', onChange = vi.fn() }) {
  const [value, setValue] = useState(initial)

  function handleChange(next) {
    setValue(next)
    onChange(next)
  }

  return <QuestionField value={value} onChange={handleChange} placeholder="Ask something" />
}

describe('QuestionField', () => {
  it('reports what is typed and counts the characters', async () => {
    const onChange = vi.fn()
    render(<ControlledField onChange={onChange} />)

    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), 'Failed payments')

    expect(onChange).toHaveBeenLastCalledWith('Failed payments')
    expect(screen.getByText('15 / 150,000')).toBeInTheDocument()
  })

  it('grows with the text up to a limit', () => {
    const { rerender } = render(<QuestionField value="" onChange={vi.fn()} />)
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveAttribute('rows', '6')

    rerender(<QuestionField value={'line\n'.repeat(10)} onChange={vi.fn()} />)
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveAttribute('rows', '12')

    rerender(<QuestionField value={'line\n'.repeat(100)} onChange={vi.fn()} />)
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveAttribute('rows', '22')
  })

  it('opens full screen and closes with the button or Escape', async () => {
    render(<ControlledField initial="Failed payments" />)

    await userEvent.click(screen.getByRole('button', { name: 'Open the question full screen' }))
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('textbox', { name: 'Question' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Open the question full screen' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Open the question full screen' }))
    await userEvent.click(screen.getByRole('button', { name: 'Exit full screen' }))
    expect(screen.getByRole('button', { name: 'Open the question full screen' })).toBeInTheDocument()
  })

  it('shows what it is given beside the field and lets the caller take a key before it', async () => {
    const onKeyDown = vi.fn(event => {
      if (event.key === 'Escape') event.preventDefault()
    })
    const onBlur = vi.fn()
    render(
      <QuestionField value="Ask @" onChange={vi.fn()} onKeyDown={onKeyDown} onBlur={onBlur}>
        <p>Pick a bot</p>
      </QuestionField>
    )

    expect(screen.getByText('Pick a bot')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Open the question full screen' }))
    await userEvent.click(screen.getByRole('textbox', { name: 'Question' }))
    await userEvent.keyboard('{Escape}')

    expect(onKeyDown).toHaveBeenCalledTimes(1)
    expect(onKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }))
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Exit full screen' }))
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it('shows nothing beside the field when it is given nothing', () => {
    const { container } = render(<QuestionField value="" onChange={vi.fn()} />)

    expect(container.querySelector('.question-field__popover')).not.toBeInTheDocument()
  })

  it('takes its label and its limit from the props', () => {
    render(<QuestionField value="Check" onChange={vi.fn()} label="Instruction" maxLength={4000} />)

    expect(screen.getByRole('textbox', { name: 'Instruction' })).toHaveAttribute('maxlength', '4000')
    expect(screen.getByText('5 / 4,000')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open the instruction full screen' })).toBeInTheDocument()
  })
})
