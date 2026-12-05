import { useState } from 'react'
import { absoluteAppUrl } from '../../../../services/services.js'
import { ROUTES } from '../../../../router/constants.js'

const SHARE_TITLE = 'Soporti Wrapped'
const SHARE_TEXT = 'The year in Soporti, in numbers. Play yours:'

export function useWrappedShare() {
  const [isCopied, setIsCopied] = useState(false)

  async function share() {
    const url = absoluteAppUrl(ROUTES.WRAPPED)

    if (navigator.share) {
      try {
        await navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url })
      } catch {}
      return
    }

    await navigator.clipboard.writeText(url)
    setIsCopied(true)
  }

  return { share, isCopied }
}
