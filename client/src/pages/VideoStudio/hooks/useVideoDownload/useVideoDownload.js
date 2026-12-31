import { useState } from 'react'
import { getVideoFile, isUnauthorized } from '../../../../services/services.js'

function saveFile(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const anchor = Object.assign(document.createElement('a'), { href: url, download: fileName })

  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function useVideoDownload({ token, videoId, onLogout, load = getVideoFile }) {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState(null)

  async function download(version, fileName) {
    setDownloading(true)
    setError(null)

    try {
      saveFile(await load(token, videoId, version), fileName)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
    } finally {
      setDownloading(false)
    }
  }

  return { download, downloading, error }
}
