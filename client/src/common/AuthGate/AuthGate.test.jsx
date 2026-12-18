import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AuthGate from './AuthGate.jsx'
import { stubPasskeyBrowser, restorePasskeyBrowser } from '../../__tests__/fake-passkeys.js'

const auth = vi.hoisted(() => ({ current: {} }))

vi.mock('../../hooks/useAuth/useAuth.js', () => ({
  useAuth: () => auth.current,
}))

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: () => <button>Google ID token</button>,
  useGoogleOAuth: () => ({ scriptLoadedSuccessfully: true }),
  useGoogleLogin: options => () => options.onSuccess({ code: 'the-code' }),
}))

beforeEach(() => {
  vi.restoreAllMocks()
  auth.current = {
    isAuthenticated: false,
    loginWithGoogle: vi.fn(),
    loginWithGoogleCode: vi.fn(),
    loginWithPassword: vi.fn(),
    loginWithPasskey: vi.fn(),
    error: null,
    isLoggingIn: false,
  }
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ password: true }) })
})

afterEach(restorePasskeyBrowser)

describe('AuthGate', () => {
  it('lets a user sign in with a passkey without entering any account details', async () => {
    stubPasskeyBrowser()
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ passkey: true }) })
    const user = userEvent.setup()

    render(
      <AuthGate>
        <p>Private chat</p>
      </AuthGate>
    )

    await user.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }))
    expect(auth.current.loginWithPasskey).toHaveBeenCalledTimes(1)
    expect(auth.current.loginWithPasskey).toHaveBeenCalledWith()
    expect(screen.queryByText('Private chat')).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Email')).not.toBeInTheDocument()
    expect(screen.queryByText(/sign-in is currently disabled/i)).not.toBeInTheDocument()
  })

  it('keeps the admin password fallback alongside passkeys even if users only have Google and passkeys', async () => {
    stubPasskeyBrowser()
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ passkey: true, google: true }) })

    render(<AuthGate admin />)

    expect(await screen.findByRole('button', { name: 'Sign in with a passkey' })).toBeEnabled()
    expect(screen.getByPlaceholderText('Password')).toBeEnabled()
    expect(screen.queryByText('Google ID token')).toBeNull()
  })

  it('hides the passkey button when the admin disables it', async () => {
    stubPasskeyBrowser()

    render(<AuthGate />)

    expect(await screen.findByPlaceholderText('Email')).toBeEnabled()
    expect(screen.queryByRole('button', { name: /passkey/i })).toBeNull()
  })

  it('renders the protected content when signed in', () => {
    auth.current.isAuthenticated = true

    render(
      <AuthGate>
        <p>Videos</p>
      </AuthGate>
    )

    expect(screen.getByText('Videos')).toBeInTheDocument()
  })

  it('shows the login screen with the enabled methods when signed out', async () => {
    const user = userEvent.setup()

    render(
      <AuthGate>
        <p>Videos</p>
      </AuthGate>
    )

    await user.type(await screen.findByPlaceholderText('Email'), 'ana@example.com')
    await user.type(screen.getByPlaceholderText('Password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(screen.queryByText('Videos')).toBeNull()
    expect(auth.current.loginWithPassword).toHaveBeenCalledTimes(1)
    expect(auth.current.loginWithPassword).toHaveBeenCalledWith('ana@example.com', 'secret')
  })

  it('shows the sign-in error', async () => {
    auth.current.error = 'Invalid credentials'

    render(
      <AuthGate>
        <p>Videos</p>
      </AuthGate>
    )

    expect(await screen.findByText('Invalid credentials')).toBeInTheDocument()
  })

  it('signs in with an authorization code when the server asks for workspace access', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ google: true, password: false, googleScopes: ['openid', 'email', 'profile'] }),
    })
    const user = userEvent.setup()

    render(
      <AuthGate>
        <p>Videos</p>
      </AuthGate>
    )

    await user.click(await screen.findByRole('button', { name: 'Sign in with Google' }))

    expect(screen.queryByRole('button', { name: 'Google ID token' })).toBeNull()
    expect(auth.current.loginWithGoogleCode).toHaveBeenCalledTimes(1)
    expect(auth.current.loginWithGoogleCode).toHaveBeenCalledWith('the-code')
  })
})
