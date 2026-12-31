import { useRef, useState } from 'react'
import { VIDEO_MAX_MESSAGE_INSTANTS } from '../../../../constants.js'
import { isSameInstant, sortInstants } from '../../instants.js'

function toInstantRef({ version, second }) {
  return { version, second }
}

function canAdd(instants, instant) {
  return instants.length < VIDEO_MAX_MESSAGE_INSTANTS && !instants.some(item => isSameInstant(item, instant))
}

export function useInstantDraft() {
  const [instants, setInstants] = useState([])
  const latest = useRef([])

  function update(next) {
    latest.current = next
    setInstants(next)
  }

  function add(instant) {
    if (canAdd(latest.current, instant)) update(sortInstants([...latest.current, instant]))
  }

  function discard(sent) {
    update(latest.current.filter(item => !sent.some(instant => isSameInstant(item, instant))))
  }

  async function sendWith(message, sendMessage) {
    const sent = latest.current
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
