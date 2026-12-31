import { useState } from 'react'
import {
  absoluteApiUrl,
  cancelVideo,
  cancelVideoExport,
  createVideoVariant,
  deleteVideo,
  exportVideoVersion,
  generateVideo,
  redraftStoryboard,
  retryVideoVersion,
  sendVideoMessage,
  shareVideoVersion,
} from '../../../../services/services.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'

export function useVideoActions({ token, id, onLogout, onVideo, onVariant }) {
  const { saving: busy, error, save } = useSaveField(onLogout)
  const [shareUrl, setShareUrl] = useState(null)

  function run(request) {
    return save(async () => {
      const { video } = await request()
      onVideo(video)
    })
  }

  function share(version) {
    return save(async () => {
      const { url, video } = await shareVideoVersion(token, id, version)

      if (video) onVideo(video)
      if (url) setShareUrl(absoluteApiUrl(url))
    })
  }

  function createVariant(change) {
    return save(async () => {
      const { video } = await createVideoVariant(token, id, change)
      onVariant(video)
    })
  }

  return {
    busy,
    error,
    shareUrl,
    sendMessage: message => run(() => sendVideoMessage(token, id, message)),
    redraft: () => run(() => redraftStoryboard(token, id)),
    generate: () => run(() => generateVideo(token, id)),
    cancel: () => run(() => cancelVideo(token, id)),
    retry: version => run(() => retryVideoVersion(token, id, version)),
    exportVersion: (version, options) => run(() => exportVideoVersion(token, id, version, options)),
    cancelExport: version => run(() => cancelVideoExport(token, id, version)),
    share,
    closeShare: () => setShareUrl(null),
    createVariant,
    remove: () => save(() => deleteVideo(token, id)),
  }
}
