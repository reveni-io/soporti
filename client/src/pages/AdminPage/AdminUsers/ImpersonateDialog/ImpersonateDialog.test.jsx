import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ImpersonateDialog from './ImpersonateDialog.jsx'

describe('ImpersonateDialog', () => {
  it('explains what the admin will see and what stays off', () => {
    render(<ImpersonateDialog name="Grace" isStarting={false} error={null} onConfirm={vi.fn()} onCancel={vi.fn()} />)

    expect(screen.getByRole('dialog', { name: 'Impersonate Grace' })).toBeInTheDocument()
    expect(screen.getByText(/see and use Soporti as Grace/)).toBeInTheDocument()
    expect(screen.getByText(/Gmail, Calendar, Zendesk, Granola/)).toHaveTextContent(
      /scheduled questions and routines cannot be created or changed/
    )
  })

  it('confirms or cancels on request', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<ImpersonateDialog name="Grace" isStarting={false} error={null} onConfirm={onConfirm} onCancel={onCancel} />)

    await user.click(screen.getByRole('button', { name: 'Impersonate Grace' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('blocks a second confirmation while the session opens and shows a failure', () => {
    render(
      <ImpersonateDialog
        name="Grace"
        isStarting
        error="Failed to open Soporti as this user"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Opening...' })).toBeDisabled()
    expect(screen.getByText('Failed to open Soporti as this user')).toBeInTheDocument()
  })
})
