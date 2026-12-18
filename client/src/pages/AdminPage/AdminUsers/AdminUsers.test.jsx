import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../../context/AuthContext.jsx'
import AdminUsers from './AdminUsers.jsx'

const sampleUsers = [
  {
    id: 1,
    email: 'boss@x.io',
    name: 'Boss',
    role: 'admin',
    hasGoogle: true,
    hasPassword: true,
    hasPasskey: true,
    hasSlack: false,
    lastLoginAt: '2026-07-01T10:00:00Z',
  },
  {
    id: 2,
    email: null,
    name: null,
    slackId: 'U0SLACK1',
    role: 'user',
    hasGoogle: false,
    hasPassword: false,
    hasSlack: true,
    lastLoginAt: null,
  },
]

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('AdminUsers', () => {
  it('lists users with role and sign-in method badges', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ users: sampleUsers }),
    })

    render(
      <AuthProvider>
        <MemoryRouter>
          <AdminUsers token="tok" onLogout={vi.fn()} />
        </MemoryRouter>
      </AuthProvider>
    )

    expect(await screen.findByText('boss@x.io')).toBeInTheDocument()
    expect(screen.getByText('google')).toBeInTheDocument()
    expect(screen.getByText('password')).toBeInTheDocument()
    expect(screen.getByText('passkey')).toBeInTheDocument()
    expect(screen.getByText('slack')).toBeInTheDocument()
    const adminBadges = screen.getAllByText('admin')
    expect(adminBadges.some(el => el.className.includes('badge--success'))).toBe(true)
    expect(screen.getByText('U0SLACK1')).toBeInTheDocument()
  })

  it('creates a user and reloads the list', async () => {
    const listResponse = { ok: true, status: 200, json: async () => ({ users: sampleUsers }) }
    const createResponse = {
      ok: true,
      status: 201,
      json: async () => ({ user: { id: 3, email: 'new@x.io', name: null, role: 'user' } }),
    }
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(listResponse)
      .mockResolvedValueOnce(createResponse)
      .mockResolvedValueOnce(listResponse)
    const user = userEvent.setup()

    render(
      <AuthProvider>
        <MemoryRouter>
          <AdminUsers token="tok" onLogout={vi.fn()} />
        </MemoryRouter>
      </AuthProvider>
    )
    await screen.findByText('boss@x.io')

    await user.type(screen.getByPlaceholderText('Email'), 'new@x.io')
    await user.type(screen.getByPlaceholderText(/^Password/), 'secret-password')
    await user.click(screen.getByRole('button', { name: /create/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(3)
    })
    const [, options] = global.fetch.mock.calls[1]
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({
      email: 'new@x.io',
      password: 'secret-password',
      name: undefined,
      role: 'user',
    })
  })

  it('surfaces a 409 duplicate-email error', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ users: [] }) })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ error: 'A user with this email already exists.' }),
      })
    const user = userEvent.setup()

    render(
      <AuthProvider>
        <MemoryRouter>
          <AdminUsers token="tok" onLogout={vi.fn()} />
        </MemoryRouter>
      </AuthProvider>
    )
    await waitFor(() => expect(global.fetch).toHaveBeenCalled())

    await user.type(screen.getByPlaceholderText('Email'), 'dup@x.io')
    await user.type(screen.getByPlaceholderText(/^Password/), 'secret-password')
    await user.click(screen.getByRole('button', { name: /create/i }))

    expect(await screen.findByText('A user with this email already exists.')).toBeInTheDocument()
  })

  it('logs out on a 401', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })

    render(
      <AuthProvider>
        <MemoryRouter>
          <AdminUsers token="expired" onLogout={onLogout} />
        </MemoryRouter>
      </AuthProvider>
    )

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalled()
    })
  })

  it('offers to impersonate users, never admins', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ users: sampleUsers }) })

    render(
      <AuthProvider>
        <MemoryRouter>
          <AdminUsers token="tok" onLogout={vi.fn()} />
        </MemoryRouter>
      </AuthProvider>
    )

    await screen.findByText('boss@x.io')
    expect(screen.getAllByRole('button', { name: 'Impersonate' })).toHaveLength(1)
  })

  it('opens the chat as the user once the admin confirms, keeping the admin session aside', async () => {
    localStorage.setItem('auth_token', 'admin-token')
    localStorage.setItem('auth_user', JSON.stringify({ email: 'boss@x.io', name: 'Boss', role: 'admin' }))
    const session = { token: 'impersonation-token', user: { email: null, name: null, role: 'user' } }
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ users: sampleUsers }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => session })
    const user = userEvent.setup()

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin/users']}>
          <Routes>
            <Route path="/admin/users" element={<AdminUsers token="admin-token" onLogout={vi.fn()} />} />
            <Route path="/chat" element={<p>Chat page</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    )
    await user.click(await screen.findByRole('button', { name: 'Impersonate' }))

    expect(screen.getByRole('dialog', { name: 'Impersonate U0SLACK1' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Impersonate U0SLACK1' }))

    expect(await screen.findByText('Chat page')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/impersonations')
    expect(options.method).toBe('POST')
    expect(options.headers.Authorization).toBe('Bearer admin-token')
    expect(JSON.parse(options.body)).toEqual({ userId: 2 })
    expect(localStorage.getItem('auth_token')).toBe('impersonation-token')
    expect(localStorage.getItem('auth_impersonator_token')).toBe('admin-token')
  })

  it('stays on the list and shows why when the server refuses', async () => {
    localStorage.setItem('auth_token', 'admin-token')
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ users: sampleUsers }) })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ error: 'Admins cannot be impersonated.' }),
      })
    const user = userEvent.setup()

    render(
      <AuthProvider>
        <MemoryRouter>
          <AdminUsers token="admin-token" onLogout={vi.fn()} />
        </MemoryRouter>
      </AuthProvider>
    )
    await user.click(await screen.findByRole('button', { name: 'Impersonate' }))
    await user.click(screen.getByRole('button', { name: 'Impersonate U0SLACK1' }))

    expect(await screen.findByText('Admins cannot be impersonated.')).toBeInTheDocument()
    expect(localStorage.getItem('auth_token')).toBe('admin-token')
    expect(localStorage.getItem('auth_impersonator_token')).toBeNull()
  })

  it('closes the confirmation without asking the server when the admin cancels', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ users: sampleUsers }) })
    const user = userEvent.setup()

    render(
      <AuthProvider>
        <MemoryRouter>
          <AdminUsers token="tok" onLogout={vi.fn()} />
        </MemoryRouter>
      </AuthProvider>
    )
    await user.click(await screen.findByRole('button', { name: 'Impersonate' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})
