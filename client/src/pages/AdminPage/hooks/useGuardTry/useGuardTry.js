import { useState } from 'react'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { tryJevGuard } from '../../../../services/services.js'

export function useGuardTry(token, guardId, onLogout) {
  const [result, setResult] = useState(null)
  const { saving: running, error, save } = useSaveField(onLogout)

  async function run({ set, text }) {
    setResult(null)
    await save(async () => setResult(await tryJevGuard(token, guardId, { set, text })))
  }

  return { result, running, error, run }
}
