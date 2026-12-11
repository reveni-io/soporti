import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../context/AuthContext.jsx'
import ImpersonationBanner from './ImpersonationBanner.jsx'

const ADMIN = { email: 'ada@x.io', name: 'Ada', role: 'admin' }
const GRACE = { email: 'grace@x.io', name: 'Grace Hopper', role: 'user' }

beforeEach(() => {
  localStorage.clear()
})

describe('ImpersonationBanner', () => {
  it('renders nothing for a normal session', () => {
    localStorage.setItem('auth_token', 'admin-token')
    localStorage.setItem('auth_user', JSON.stringify(ADMIN))

    render(
      <AuthProvider>
        <MemoryRouter>
          <ImpersonationBanner />
        </MemoryRouter>
      </AuthProvider>
    )

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('names the impersonated user and takes the admin back to the users list on exit', async () => {
    localStorage.setItem('auth_token', 'impersonation-token')
    localStorage.setItem('auth_user', JSON.stringify(GRACE))
    localStorage.setItem('auth_impersonator_token', 'admin-token')
    localStorage.setItem('auth_impersonator_user', JSON.stringify(ADMIN))
    const user = userEvent.setup()

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/chat']}>
          <ImpersonationBanner />
          <Routes>
            <Route path="/chat" element={<p>Chat page</p>} />
            <Route path="/admin/users" element={<p>Users page</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    )

    expect(screen.getByRole('status')).toHaveTextContent('Viewing as Grace Hopper')

    await user.click(screen.getByRole('button', { name: 'Exit' }))

    expect(screen.getByText('Users page')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(localStorage.getItem('auth_token')).toBe('admin-token')
    expect(JSON.parse(localStorage.getItem('auth_user'))).toEqual(ADMIN)
    expect(localStorage.getItem('auth_impersonator_token')).toBeNull()
  })

  it('falls back to the email when the user has no name', () => {
    localStorage.setItem('auth_token', 'impersonation-token')
    localStorage.setItem('auth_user', JSON.stringify({ ...GRACE, name: null }))
    localStorage.setItem('auth_impersonator_token', 'admin-token')
    localStorage.setItem('auth_impersonator_user', JSON.stringify(ADMIN))

    render(
      <AuthProvider>
        <MemoryRouter>
          <ImpersonationBanner />
        </MemoryRouter>
      </AuthProvider>
    )

    expect(screen.getByRole('status')).toHaveTextContent('Viewing as grace@x.io')
  })
})
