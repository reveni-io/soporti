import { buildLibrary } from '../../video-library.js'

export function useVideoLibrary(videos, query) {
  const groups = buildLibrary(videos, query)

  return { groups, hasMatches: groups.length > 0 }
}
