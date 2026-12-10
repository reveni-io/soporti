import * as shortcut from '../shortcut/client.js'

const SHORTCUT_REF = /\bsc-?(\d+)\b|app\.shortcut\.com\/[^/\s]+\/(?:story|epic)\/(\d+)/gi
const MAX_STORIES = 3

export async function loadSpec(pr, { logger = console } = {}) {
  const ids = extractShortcutIds(pr)
  const configured = await shortcut.isConfigured()

  if (!configured) return { configured, stories: ids.map(id => ({ id, story: null })) }

  const stories = await Promise.all(ids.map(id => fetchReference(id, logger)))

  return { configured, stories }
}

function extractShortcutIds({ headRef, title, body }) {
  const ids = [headRef, title, body]
    .filter(source => typeof source === 'string')
    .flatMap(source => [...source.matchAll(SHORTCUT_REF)])
    .map(match => parseInt(match[1] ?? match[2], 10))

  return [...new Set(ids)].slice(0, MAX_STORIES)
}

async function fetchReference(id, logger) {
  try {
    return { id, story: await shortcut.getStory(id) }
  } catch (storyErr) {
    return fetchEpic(id, storyErr, logger)
  }
}

async function fetchEpic(id, storyErr, logger) {
  try {
    return { id, story: null, epic: await shortcut.getEpic(id) }
  } catch (epicErr) {
    logger.warn(
      `[review] Could not load Shortcut story or epic sc-${id} (${storyErr.message}; ${epicErr.message}); the reviewer is told to fetch it`
    )
    return { id, story: null }
  }
}
