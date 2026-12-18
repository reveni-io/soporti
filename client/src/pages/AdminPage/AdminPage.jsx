import { useEffect, useState } from 'react'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useAuthMethods } from '../../hooks/useAuthMethods/useAuthMethods.js'
import { getAdminStatus } from '../../services/services.js'
import Login from '../../common/Login/Login.jsx'
import AdminLayout from './AdminLayout/AdminLayout.jsx'
import AdminNotice from './AdminNotice/AdminNotice.jsx'
import BootstrapForm from './BootstrapForm/BootstrapForm.jsx'
import './AdminPage.css'

export default function AdminPage() {
  const {
    token,
    user,
    isAuthenticated,
    loginWithPassword,
    loginWithPasskey,
    bootstrapAdmin,
    logout,
    error: authError,
    isLoggingIn,
  } = useAuth()
  const [adminExists, setAdminExists] = useState(null)
  const [statusError, setStatusError] = useState(null)
  const methods = useAuthMethods(adminExists && !isAuthenticated)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const data = await getAdminStatus()
        if (active) setAdminExists(data.adminExists)
      } catch (err) {
        if (active) setStatusError(err.message)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  async function handleBootstrap(email, password, name, setupCode) {
    const ok = await bootstrapAdmin(email, password, name, setupCode)
    if (ok) setAdminExists(true)
    return ok
  }

  if (statusError) {
    return (
      <AdminNotice title="Admin">
        <p className="alert alert--error">{statusError}</p>
      </AdminNotice>
    )
  }

  if (adminExists === null) {
    return (
      <AdminNotice title="Admin">
        <p className="admin__muted">Loading...</p>
      </AdminNotice>
    )
  }

  if (!adminExists) {
    return <BootstrapForm onBootstrap={handleBootstrap} error={authError} isLoading={isLoggingIn} />
  }

  if (!isAuthenticated) {
    return (
      <Login
        onPasswordLogin={loginWithPassword}
        onPasskeyLogin={methods?.passkey && loginWithPasskey}
        error={authError}
        isLoading={isLoggingIn}
      />
    )
  }

  if (user?.role !== 'admin') {
    return (
      <AdminNotice title="Admin">
        <p className="alert alert--error">This page requires an admin account.</p>
        <button className="btn btn--secondary" onClick={logout}>
          Log out
        </button>
      </AdminNotice>
    )
  }

  return <AdminLayout token={token} user={user} onLogout={logout} />
}
