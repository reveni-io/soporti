import { useState } from 'react'
import { VIDEO_MAX_MESSAGE_INSTANTS } from '../../../../constants.js'
import { isSameInstant, sortInstants } from '../../instants.js'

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

  return {
    instants,
    isFull: instants.length >= VIDEO_MAX_MESSAGE_INSTANTS,
    add,
    remove: instant => discard([instant]),
    discard,
  }
}
