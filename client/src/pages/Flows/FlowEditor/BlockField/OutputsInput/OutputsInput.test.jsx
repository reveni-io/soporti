import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OutputsInput from './OutputsInput.jsx'

describe('OutputsInput', () => {
  it('names up to three fields the agent gives back', async () => {
    const onChange = vi.fn()

    const { rerender } = render(<OutputsInput onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Add field' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(['field_1'])

    rerender(<OutputsInput value={['field_2']} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Add field' }))

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith(['field_2', 'field_1'])

    rerender(<OutputsInput value={['a', 'b', 'c']} onChange={onChange} />)

    await userEvent.clear(screen.getAllByRole('textbox', { name: 'Field name' })[1])
    await userEvent.paste('Next Step')

    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenLastCalledWith(['a', 'next_step', 'c'])

    await userEvent.click(screen.getByRole('button', { name: 'Remove a' }))

    expect(onChange).toHaveBeenCalledTimes(4)
    expect(onChange).toHaveBeenLastCalledWith(['b', 'c'])
    expect(screen.getByRole('button', { name: 'Add field' })).toBeDisabled()
  })

  it('keeps a field name the server would refuse out of the flow and says why', async () => {
    const onChange = vi.fn()

    render(<OutputsInput value={['a', 'b']} onChange={onChange} />)

    const second = screen.getAllByRole('textbox', { name: 'Field name' })[1]

    await userEvent.clear(second)
    await userEvent.type(second, '2nd')
    await userEvent.clear(second)
    await userEvent.type(second, 'a')

    expect(onChange).not.toHaveBeenCalled()
    expect(second).toHaveValue('a')
    expect(second).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Start with a letter and use a name no other field has. It keeps “b”.')).toBeInTheDocument()
  })

  it('shows the kept name again once the field that had the typed name is removed', async () => {
    const onChange = vi.fn()

    const { rerender } = render(<OutputsInput value={['a', 'b']} onChange={onChange} />)

    const first = screen.getAllByRole('textbox', { name: 'Field name' })[0]

    await userEvent.clear(first)
    await userEvent.type(first, 'b')
    await userEvent.click(screen.getByRole('button', { name: 'Remove b' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(['a'])

    rerender(<OutputsInput value={['a']} onChange={onChange} />)

    expect(first).toHaveValue('a')
    expect(first).toHaveAttribute('aria-invalid', 'false')
    expect(screen.queryByText(/It keeps/)).not.toBeInTheDocument()
  })
})
