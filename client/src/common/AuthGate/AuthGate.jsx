import Login from '../Login/Login.jsx'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useAuthMethods } from '../../hooks/useAuthMethods/useAuthMethods.js'

export default function AuthGate({ children, admin = false, requestGoogleAccess = true }) {
  const { isAuthenticated } = useAuth()

  if (isAuthenticated) return children ?? null

  return <SignIn admin={admin} requestGoogleAccess={requestGoogleAccess} />
}

function SignIn({ admin, requestGoogleAccess }) {
  const { loginWithGoogle, loginWithGoogleCode, loginWithPassword, loginWithPasskey, error, isLoggingIn } = useAuth()
  const methods = useAuthMethods()

  return (
    <Login
      onLogin={!admin && methods?.google ? loginWithGoogle : undefined}
      onGoogleCode={loginWithGoogleCode}
      googleScopes={requestGoogleAccess ? methods?.googleScopes : null}
      onPasswordLogin={admin || methods?.password ? loginWithPassword : undefined}
      onPasskeyLogin={methods?.passkey ? loginWithPasskey : undefined}
      error={error}
      isLoading={isLoggingIn || (!admin && methods === null)}
    />
  )
}
