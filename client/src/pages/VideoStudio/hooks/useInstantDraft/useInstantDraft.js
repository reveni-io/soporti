import { useState } from 'react'
import { VIDEO_MAX_MESSAGE_INSTANTS } from '../../../../constants.js'
import { isSameInstant, sortInstants } from '../../instants.js'

function toInstantRef({ version, second }) {
  return { version, second }
}

export function useInstantDraft() {
  const [instants, setInstants] = useState([])

  function add(instant) {
    setInstants(previous => {
      if (previous.length >= VIDEO_MAX_MESSAGE_INSTANTS) return previous
      if (previous.some(item => isSameInstant(item, instant))) return previous

      return sortInstants([...previous, instant])
    })
  }

  function discard(sent) {
    setInstants(previous => previous.filter(item => !sent.some(instant => isSameInstant(item, instant))))
  }

  async function sendWith(message, sendMessage) {
    const sent = instants
    const isAccepted = await sendMessage({ ...message, instants: sent.map(toInstantRef) })

    if (isAccepted) discard(sent)

    return isAccepted
  }

  return {
    instants,
    isFull: instants.length >= VIDEO_MAX_MESSAGE_INSTANTS,
    add,
    remove: instant => discard([instant]),
    sendWith,
  }
}
