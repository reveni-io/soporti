import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SignInMethods from './SignInMethods.jsx'

describe('SignInMethods', () => {
  it('reflects which methods are enabled', () => {
    render(<SignInMethods googleEnabled passwordEnabled={false} saving={false} error={null} onToggle={vi.fn()} />)

    const [google, password] = screen.getAllByRole('checkbox')
    expect(google).toBeChecked()
    expect(password).not.toBeChecked()
  })

  it('reports which method was toggled', async () => {
    const onToggle = vi.fn()
    const user = userEvent.setup()
    render(<SignInMethods googleEnabled passwordEnabled saving={false} error={null} onToggle={onToggle} />)

    const [google, password] = screen.getAllByRole('checkbox')
    await user.click(google)
    await user.click(password)

    expect(onToggle).toHaveBeenNthCalledWith(1, 'google')
    expect(onToggle).toHaveBeenNthCalledWith(2, 'password')
  })

  it('warns that the password form is hidden when it is disabled', () => {
    render(<SignInMethods googleEnabled passwordEnabled={false} saving={false} error={null} onToggle={vi.fn()} />)

    expect(screen.getByText(/cannot lock yourself out/i)).toBeInTheDocument()
    expect(screen.queryByText(/regular users cannot sign in at all/i)).not.toBeInTheDocument()
  })

  it('warns that regular users cannot sign in when all methods are disabled', () => {
    render(
      <SignInMethods googleEnabled={false} passwordEnabled={false} saving={false} error={null} onToggle={vi.fn()} />
    )

    expect(screen.getByText(/regular users cannot sign in at all/i)).toBeInTheDocument()
  })

  it('warns about recovery when passkeys are the only enabled method', () => {
    render(
      <SignInMethods
        googleEnabled={false}
        passwordEnabled={false}
        passkeyEnabled
        passkeyOrigin={window.location.origin}
        onToggle={vi.fn()}
      />
    )

    expect(screen.getByRole('checkbox', { name: /passkeys/i })).toBeChecked()
    expect(screen.getByText(/already have a passkey/i)).toBeInTheDocument()
    expect(screen.queryByText(/regular users cannot sign in at all/i)).toBeNull()
  })

  it('explains how to configure a mismatched origin and prevents enabling passkeys there', () => {
    render(<SignInMethods passwordEnabled passkeyOrigin="https://other.example.org" onToggle={vi.fn()} />)

    expect(screen.getByRole('checkbox', { name: /passkeys/i })).toBeDisabled()
    expect(screen.getByText('PUBLIC_URL')).toBeInTheDocument()
  })

  it('lets the admin switch passkeys off even if the configured URL changed', async () => {
    const user = userEvent.setup()
    const onToggle = vi.fn()
    render(<SignInMethods passwordEnabled passkeyEnabled passkeyOrigin={null} onToggle={onToggle} />)

    await user.click(screen.getByRole('checkbox', { name: /passkeys/i }))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith('passkey')
  })

  it('disables the switches while saving and shows the error', () => {
    render(<SignInMethods googleEnabled passwordEnabled saving error="Failed to save" onToggle={vi.fn()} />)

    screen.getAllByRole('checkbox').forEach(checkbox => expect(checkbox).toBeDisabled())
    expect(screen.getByText('Failed to save')).toBeInTheDocument()
  })
})
