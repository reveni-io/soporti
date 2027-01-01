import { useState } from 'react'
import { shareFlowTemplate } from '../../../../services/services.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'

export function useShareFlowTemplate({ token, onLogout, onShared }) {
  const [flowId, setFlowId] = useState('')
  const [about, setAbout] = useState('')
  const { saving, error, save } = useSaveField(onLogout)

  async function handleShare() {
    const isShared = await save(() => shareFlowTemplate(token, { flowId: Number(flowId), about }))

    if (!isShared) return

    setFlowId('')
    setAbout('')
    onShared()
  }

  return { flowId, setFlowId, about, setAbout, saving, error, canShare: Boolean(flowId && about.trim()), handleShare }
}
