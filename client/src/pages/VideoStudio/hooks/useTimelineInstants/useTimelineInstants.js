import { isSameInstant, listSentInstants } from '../../instants.js'

export function useTimelineInstants({ messages, drafts, version }) {
  const draft = drafts.filter(instant => instant.version === version)
  const sent = listSentInstants(messages, version).filter(instant => !draft.some(item => isSameInstant(item, instant)))

  return { draft, sent }
}
