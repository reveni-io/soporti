import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OutputName from './OutputName.jsx'

describe('OutputName', () => {
  it('renames the field once the name is one the server takes', async () => {
    const onRename = vi.fn()

    render(<OutputName name="summary" isTaken={() => false} onRename={onRename} onRemove={vi.fn()} />)

    await userEvent.clear(screen.getByRole('textbox', { name: 'Field name' }))
    await userEvent.paste('Next Step')

    expect(onRename).toHaveBeenCalledTimes(1)
    expect(onRename).toHaveBeenCalledWith('next_step')
  })

  it('keeps a name another field has out of the flow and says why', async () => {
    const onRename = vi.fn()

    render(<OutputName name="b" isTaken={candidate => candidate === 'a'} onRename={onRename} onRemove={vi.fn()} />)

    await userEvent.clear(screen.getByRole('textbox', { name: 'Field name' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Field name' }), 'a')

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'Field name' })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Start with a letter and use a name no other field has. It keeps “b”.')).toBeInTheDocument()
  })

  it('removes the field', async () => {
    const onRemove = vi.fn()

    render(<OutputName name="summary" isTaken={() => false} onRename={vi.fn()} onRemove={onRemove} />)

    await userEvent.click(screen.getByRole('button', { name: 'Remove summary' }))

    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledWith()
  })
})
