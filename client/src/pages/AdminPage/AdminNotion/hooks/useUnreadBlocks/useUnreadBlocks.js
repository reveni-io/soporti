import { useState } from 'react'
import { getNotionUnreadBlocks } from '../../../../../services/services.js'
import { useSaveField } from '../../../../../hooks/useSaveField/useSaveField.js'

function blockUrl(pageUrl, blockId) {
  return `${pageUrl}#${blockId.replaceAll('-', '')}`
}

export function useUnreadBlocks({ token, page, onLogout }) {
  const [blocks, setBlocks] = useState(null)
  const { saving: loading, error, save } = useSaveField(onLogout)

  function load() {
    return save(async () => {
      const data = await getNotionUnreadBlocks(token, page.id)
      setBlocks(data.blockIds.map(id => ({ id, url: blockUrl(page.url, id) })))
    })
  }

  return { blocks, loading, error, load }
}
