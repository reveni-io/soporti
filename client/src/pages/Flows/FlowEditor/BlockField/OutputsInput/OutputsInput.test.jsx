import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OutputsInput from './OutputsInput.jsx'
import { keptNameHelpFixture } from './__fixtures__/output-name.js'

const IT_KEEPS_RE = /It keeps/

const FIELD_NAME = 'Field name'
const ADD_FIELD = 'Add field'

describe('OutputsInput', () => {
  it('names up to three fields the agent gives back', async () => {
    const onChange = vi.fn()

    const { rerender } = render(<OutputsInput onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: ADD_FIELD }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(['field_1'])

    rerender(<OutputsInput value={['field_2']} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: ADD_FIELD }))

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith(['field_2', 'field_1'])

    rerender(<OutputsInput value={['a', 'b', 'c']} onChange={onChange} />)

    await userEvent.clear(screen.getAllByRole('textbox', { name: FIELD_NAME })[1])
    await userEvent.paste('Next Step')

    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenLastCalledWith(['a', 'next_step', 'c'])

    await userEvent.click(screen.getByRole('button', { name: 'Remove a' }))

    expect(onChange).toHaveBeenCalledTimes(4)
    expect(onChange).toHaveBeenLastCalledWith(['b', 'c'])
    expect(screen.getByRole('button', { name: ADD_FIELD })).toBeDisabled()
  })

  it('keeps a field name the server would refuse out of the flow and says why', async () => {
    const onChange = vi.fn()

    render(<OutputsInput value={['a', 'b']} onChange={onChange} />)

    const second = screen.getAllByRole('textbox', { name: FIELD_NAME })[1]

    await userEvent.clear(second)
    await userEvent.type(second, '2nd')
    await userEvent.clear(second)
    await userEvent.type(second, 'a')

    expect(onChange).not.toHaveBeenCalled()
    expect(second).toHaveValue('a')
    expect(second).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(keptNameHelpFixture)).toBeInTheDocument()
  })

  it('takes the typed name once the field that had it is removed', async () => {
    const onChange = vi.fn()

    const { rerender } = render(<OutputsInput value={['a', 'b']} onChange={onChange} />)

    const first = screen.getAllByRole('textbox', { name: FIELD_NAME })[0]

    await userEvent.clear(first)
    await userEvent.type(first, 'b')
    await userEvent.click(screen.getByRole('button', { name: 'Remove b' }))

    rerender(<OutputsInput value={['a']} onChange={onChange} />)

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.calls).toEqual([[['a']], [['b']]])

    rerender(<OutputsInput value={['b']} onChange={onChange} />)

    expect(first).toHaveValue('b')
    expect(first).toHaveAttribute('aria-invalid', 'false')
    expect(screen.queryByText(IT_KEEPS_RE)).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.calls).toEqual([[['a']], [['b']]])
  })

  it('takes the typed name once an earlier field that had it is removed', async () => {
    const onChange = vi.fn()

    const { rerender } = render(<OutputsInput value={['a', 'b']} onChange={onChange} />)

    const second = screen.getAllByRole('textbox', { name: FIELD_NAME })[1]

    await userEvent.clear(second)
    await userEvent.type(second, 'a')
    await userEvent.click(screen.getByRole('button', { name: 'Remove a' }))

    rerender(<OutputsInput value={['b']} onChange={onChange} />)

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.calls).toEqual([[['b']], [['a']]])

    rerender(<OutputsInput value={['a']} onChange={onChange} />)

    expect(screen.getByRole('textbox', { name: FIELD_NAME })).toHaveValue('a')
    expect(screen.getByRole('textbox', { name: FIELD_NAME })).toHaveAttribute('aria-invalid', 'false')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('takes the typed name once the field that had it is renamed', async () => {
    const onChange = vi.fn()

    const { rerender } = render(<OutputsInput value={['a', 'b']} onChange={onChange} />)

    const [first, second] = screen.getAllByRole('textbox', { name: FIELD_NAME })

    await userEvent.clear(first)
    await userEvent.type(first, 'b')
    await userEvent.clear(second)
    await userEvent.type(second, 'c')

    rerender(<OutputsInput value={['a', 'c']} onChange={onChange} />)

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.calls).toEqual([[['a', 'c']], [['b', 'c']]])

    rerender(<OutputsInput value={['b', 'c']} onChange={onChange} />)

    expect(first).toHaveValue('b')
    expect(second).toHaveValue('c')
    expect(first).toHaveAttribute('aria-invalid', 'false')
    expect(screen.queryByText(IT_KEEPS_RE)).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.calls).toEqual([[['a', 'c']], [['b', 'c']]])
  })
})
