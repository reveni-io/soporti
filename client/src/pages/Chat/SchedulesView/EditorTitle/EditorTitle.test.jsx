import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EditorTitle from './EditorTitle.jsx'

describe('EditorTitle', () => {
  it('shows the value under its label and its limit', () => {
    render(<EditorTitle label="Name" placeholder="Name it" maxLength={20} value="Digest" onChange={vi.fn()} />)

    const input = screen.getByRole('textbox', { name: 'Name' })
    expect(input).toHaveValue('Digest')
    expect(input).toHaveAttribute('maxlength', '20')
    expect(input).toHaveAttribute('placeholder', 'Name it')
  })

  it('reports the text that is typed', async () => {
    const onChange = vi.fn()
    render(<EditorTitle label="Name" placeholder="" maxLength={20} value="" onChange={onChange} />)

    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'A')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('A')
  })
})
