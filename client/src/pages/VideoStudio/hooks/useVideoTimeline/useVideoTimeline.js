import { findScene, isSameInstant, listSentInstants } from '../../instants.js'

function withPosition(instants, duration) {
  return instants.map(instant => ({ ...instant, at: Math.min(instant.second / duration, 1) }))
}

export function useVideoTimeline({ messages, drafts, version, scenes, time, duration }) {
  const draft = drafts.filter(instant => instant.version === version)
  const sent = listSentInstants(messages, version).filter(instant => !draft.some(item => isSameInstant(item, instant)))

  return {
    draft: withPosition(draft, duration),
    sent: withPosition(sent, duration),
    hasPins: draft.length + sent.length > 0,
    currentScene: findScene(scenes, time),
  }
}
