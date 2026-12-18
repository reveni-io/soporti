import { useEffect, useState } from 'react'
import { getAuthMethods } from '../../services/services.js'

const FALLBACK_METHODS = { google: true, password: true, passkey: false, googleScopes: null }

function parseGoogleScopes(scopes) {
  if (!Array.isArray(scopes) || scopes.length === 0) return null

  return scopes
}

export function useAuthMethods(enabled = true) {
  const [methods, setMethods] = useState(null)

  useEffect(() => {
    if (!enabled) {
      setMethods(null)
      return
    }

    let active = true
    async function load() {
      try {
        const data = await getAuthMethods()
        if (!active) return
        setMethods({
          google: Boolean(data.google),
          password: Boolean(data.password),
          passkey: Boolean(data.passkey),
          googleScopes: parseGoogleScopes(data.googleScopes),
        })
      } catch {
        if (active) setMethods(FALLBACK_METHODS)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [enabled])

  return methods
}
