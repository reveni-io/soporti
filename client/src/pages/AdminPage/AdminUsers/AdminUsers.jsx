import { useEffect, useState, useCallback } from 'react'
import { getAdminUsers, isUnauthorized } from '../../../services/services.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import { useImpersonation } from '../hooks/useImpersonation/useImpersonation.js'
import CreateUserForm from './CreateUserForm/CreateUserForm.jsx'
import ImpersonateDialog from './ImpersonateDialog/ImpersonateDialog.jsx'
import UsersTable from './UsersTable/UsersTable.jsx'

function displayName(user) {
  return user.name || user.email || user.slackId
}

export default function AdminUsers({ token, onLogout }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const impersonation = useImpersonation(token, onLogout)

  const load = useCallback(async () => {
    try {
      const data = await getAdminUsers(token)
      setUsers(data.users)
      setError(null)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [token, onLogout])

  useEffect(() => {
    load()
  }, [load])

  return (
    <AdminSection title="Users">
      <p className="admin__muted">
        Create accounts with a password here or allow Google sign-in in Authentication. Once signed in, users can add
        passkeys in Settings if enabled.
      </p>

      {error && <p className="alert alert--error">{error}</p>}

      <UsersTable users={users} loading={loading} onImpersonate={impersonation.choose} />

      <h3 className="admin__subsection-title">Create user</h3>

      <CreateUserForm token={token} onLogout={onLogout} onCreated={load} />

      {impersonation.candidate && (
        <ImpersonateDialog
          name={displayName(impersonation.candidate)}
          isStarting={impersonation.isStarting}
          error={impersonation.error}
          onConfirm={impersonation.confirm}
          onCancel={impersonation.cancel}
        />
      )}
    </AdminSection>
  )
}
