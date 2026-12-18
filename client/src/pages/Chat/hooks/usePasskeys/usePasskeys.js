import { useEffect, useRef, useState } from 'react'
import { useAuthedConfig } from '../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { canRegisterPasskeys, registerPasskey } from '../../../../services/passkeys.js'
import { getPasskeys, removePasskey } from '../../../../services/services.js'

export function usePasskeys(token, onLogout) {
  const { config, error: loadError, patchConfig, reload } = useAuthedConfig(getPasskeys, token, onLogout)
  const { save, saving, error, clearError } = useSaveField(onLogout)
  const [pendingId, setPendingId] = useState(null)
  const [message, setMessage] = useState('')
  const registration = useRef(null)
  const isSupported = canRegisterPasskeys()
  const canRegister = Boolean(config?.enabled && isSupported)
  const showSignIn = Boolean(config?.requiresSignIn && (config.passkeys.length > 0 || canRegister))

  useEffect(() => {
    return () => registration.current?.abort()
  }, [token])

  function confirmRemoval(id) {
    clearError()
    setMessage('')
    setPendingId(id)
  }

  function handleChangeError(err) {
    if (err.status === 403) {
      setPendingId(null)
      reload()
    }

    throw err
  }

  async function apply(change, success) {
    setMessage('')
    const saved = await save(() => change().catch(handleChangeError))
    if (!saved) return false

    setMessage(success)
    setPendingId(null)
    return true
  }

  function add(name) {
    const controller = new AbortController()
    registration.current = controller

    return apply(async () => {
      const { passkey } = await registerPasskey(token, name.trim(), controller.signal)
      patchConfig(({ passkeys }) => ({ passkeys: [passkey, ...passkeys] }))
    }, 'Passkey added.')
  }

  function remove() {
    return apply(async () => {
      await removePasskey(token, pendingId)
      patchConfig(({ passkeys }) => ({ passkeys: passkeys.filter(key => key.id !== pendingId) }))
    }, 'Passkey removed.')
  }

  return {
    config,
    loadError,
    isSupported,
    showSignIn,
    showAdd: canRegister && !config.requiresSignIn,
    saving,
    error,
    message,
    pendingId,
    confirmRemoval,
    add,
    remove,
  }
}
