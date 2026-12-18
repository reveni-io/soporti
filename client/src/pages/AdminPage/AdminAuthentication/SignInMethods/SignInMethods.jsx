import AdminSection from '../../AdminSection/AdminSection.jsx'

export default function SignInMethods({
  googleEnabled,
  passwordEnabled,
  passkeyEnabled = false,
  passkeyOrigin,
  saving,
  error,
  onToggle,
}) {
  const originMatches = passkeyOrigin === window.location.origin

  return (
    <AdminSection title="Sign-in methods">
      <p className="admin__muted">Choose how users can sign in. The login page only shows the enabled methods.</p>

      {error && <p className="alert alert--error">{error}</p>}

      <MethodSwitch
        label="Google sign-in"
        description="One-click sign-in with a Google account."
        checked={googleEnabled}
        disabled={saving}
        onChange={() => onToggle('google')}
      />

      <MethodSwitch
        label="Email & password"
        description="Accounts created by an admin in the Users section."
        checked={passwordEnabled}
        disabled={saving}
        onChange={() => onToggle('password')}
      />

      <MethodSwitch
        label="Passkeys"
        description="Users add a passkey in Settings after signing in. It works independently of Google and password sign-in."
        checked={passkeyEnabled}
        disabled={saving || (!passkeyEnabled && !originMatches)}
        onChange={() => onToggle('passkey')}
      />

      {!originMatches && (
        <p className="note">
          To enable passkeys here, set <code>PUBLIC_URL</code> to the HTTPS origin of the web app and restart the
          server. Local development can use <code>http://localhost:5173</code>.
        </p>
      )}

      {!passwordEnabled && (
        <p className="note">
          The email &amp; password form is hidden on the login page. Admins can always sign in with their password at{' '}
          <code>/admin</code> — you cannot lock yourself out.
        </p>
      )}

      {!googleEnabled && !passwordEnabled && passkeyEnabled && (
        <p className="alert alert--warning">
          {originMatches
            ? 'Only users who already have a passkey can sign in. Keep another method available for setup and recovery.'
            : 'Regular users cannot sign in at this address. Enable another method or fix the passkey URL.'}
        </p>
      )}

      {!googleEnabled && !passwordEnabled && !passkeyEnabled && (
        <p className="alert alert--warning">
          All methods are disabled, so regular users cannot sign in at all. Admins keep access via <code>/admin</code>.
        </p>
      )}
    </AdminSection>
  )
}

function MethodSwitch({ label, description, checked, disabled, onChange }) {
  return (
    <label className="admin__switch">
      <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} />
      <span className="admin__switch-slider" aria-hidden="true" />
      <span className="admin__switch-label">
        {label}
        <span className="admin__muted">{description}</span>
      </span>
    </label>
  )
}
