import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { stubPasskeyBrowser, restorePasskeyBrowser } from '../../../../__tests__/fake-passkeys.js'
import PasskeysTab from './PasskeysTab.jsx'

const KEY = { id: 'first', name: 'Phone', createdAt: '2026-01-24T10:30:00.000Z', lastUsedAt: null }
const OPTIONS = { options: { challenge: 'challenge' } }
const LIST = { enabled: true, requiresSignIn: false, passkeys: [KEY] }
const EMPTY = { ...LIST, passkeys: [] }
let browser

function response(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  browser = stubPasskeyBrowser()
  global.fetch = vi.fn()
})
afterEach(restorePasskeyBrowser)

describe('PasskeysTab', () => {
  it('loads only the owner’s passkey metadata and shows each last use', async () => {
    const laptop = { ...KEY, id: 'second', name: 'Laptop', lastUsedAt: '2026-04-12T09:00:00.000Z' }
    global.fetch.mockResolvedValue(response({ ...LIST, passkeys: [laptop, KEY] }))

    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    expect(screen.getByText(/Loading passkeys/)).toBeInTheDocument()
    expect(await screen.findByText('Laptop')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent(/Last used/)
    expect(items[1]).toHaveTextContent(/Never used/)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/passkeys', {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })

  it('adds a named passkey from the server response and resets the form', async () => {
    const user = userEvent.setup()
    const credential = { id: 'saved-key' }
    browser.create.mockResolvedValue({ toJSON: () => credential })
    global.fetch
      .mockResolvedValueOnce(response(EMPTY))
      .mockResolvedValueOnce(response(OPTIONS))
      .mockResolvedValueOnce(response({ passkey: KEY }, 201))

    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('No passkeys yet.')).toBeInTheDocument()
    const input = screen.getByRole('textbox', { name: 'Passkey name' })
    const submit = screen.getByRole('button', { name: 'Add passkey' })
    expect(submit).toBeDisabled()
    await user.type(input, '   ')
    expect(submit).toBeDisabled()
    await user.type(input, 'Phone  ')
    await user.click(submit)

    expect(await screen.findByText('Phone')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Passkey added.')
    expect(input).toHaveValue('')
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch).toHaveBeenNthCalledWith(
      3,
      '/api/auth/passkeys/register/verify',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer tok' }),
        body: JSON.stringify({ name: 'Phone', credential }),
      })
    )
  })

  it('keeps the name after a cancellation and restores the add button', async () => {
    const user = userEvent.setup()
    browser.create.mockRejectedValue(new DOMException('cancel', 'NotAllowedError'))
    global.fetch.mockResolvedValueOnce(response(EMPTY)).mockResolvedValueOnce(response(OPTIONS))

    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    await user.type(await screen.findByRole('textbox', { name: 'Passkey name' }), 'Phone')
    await user.click(screen.getByRole('button', { name: 'Add passkey' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/cancelled or timed out/)
    expect(screen.getByRole('button', { name: 'Add passkey' })).toBeEnabled()
    expect(screen.getByRole('textbox')).toHaveValue('Phone')
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenLastCalledWith(
      '/api/auth/passkeys/register/options',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('allows cancellation and removes the confirmed passkey after revocation succeeds', async () => {
    const user = userEvent.setup()
    global.fetch.mockResolvedValueOnce(response(LIST)).mockResolvedValueOnce(response({ ok: true }))

    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: 'Remove Phone' }))
    expect(screen.getByText(/delete the saved copy/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Remove passkey' })).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Remove Phone' }))
    await user.click(screen.getByRole('button', { name: 'Remove passkey' }))

    expect(await screen.findByText('No passkeys yet.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Passkey removed.')
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, '/api/auth/passkeys/first', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok' },
    })
  })

  it('keeps the last passkey and explains the recovery requirement when the server blocks removal', async () => {
    const user = userEvent.setup()
    global.fetch
      .mockResolvedValueOnce(response(LIST))
      .mockResolvedValueOnce(response({ error: 'Add another passkey first.' }, 409))

    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: 'Remove Phone' }))
    await user.click(screen.getByRole('button', { name: 'Remove passkey' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Add another passkey first.')
    expect(screen.getByText('Phone')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('textbox')).toBeEnabled()
  })

  it('requires a deliberate sign out before managing passkeys from an older session', async () => {
    const user = userEvent.setup()
    const onLogout = vi.fn()
    global.fetch.mockResolvedValueOnce(response({ ...LIST, requiresSignIn: true }))

    render(<PasskeysTab token="tok" onLogout={onLogout} />)

    expect(await screen.findByText(/sign in again/i)).toBeInTheDocument()
    expect(screen.getByText('Phone')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Phone' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(onLogout).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('permits revocation but no creation if the admin disabled passkeys', async () => {
    global.fetch.mockResolvedValueOnce(response({ ...LIST, enabled: false }))
    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText(/admin needs to enable passkeys/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Phone' })).toBeEnabled()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('offers sign-in again if the management window expires while the tab is open', async () => {
    const user = userEvent.setup()
    const onLogout = vi.fn()
    global.fetch
      .mockResolvedValueOnce(response(LIST))
      .mockResolvedValueOnce(response({ error: 'Sign in again before managing passkeys.' }, 403))
      .mockResolvedValueOnce(response({ ...LIST, requiresSignIn: true }))

    render(<PasskeysTab token="tok" onLogout={onLogout} />)

    await user.click(await screen.findByRole('button', { name: 'Remove Phone' }))
    await user.click(screen.getByRole('button', { name: 'Remove passkey' }))

    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeEnabled()
    expect(screen.getByText('Phone')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove passkey' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(onLogout).not.toHaveBeenCalled()
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/passkeys', expect.objectContaining({ method: 'GET' }))
  })

  it('still shows existing credentials on an unsupported browser', async () => {
    vi.stubGlobal('isSecureContext', false)
    global.fetch.mockResolvedValueOnce(response(LIST))
    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText(/supported browser/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Phone' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Add passkey' })).toBeNull()
  })

  it('surfaces a load failure without offering stale actions', async () => {
    global.fetch.mockResolvedValueOnce(response({ error: 'Unavailable.' }, 503))

    render(<PasskeysTab token="tok" onLogout={vi.fn()} />)

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Unavailable.'))
    expect(screen.queryByRole('button')).toBeNull()
  })
})
