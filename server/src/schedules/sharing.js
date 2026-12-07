import { MAX_SCHEDULE_SHARES } from '../constants.js'

function isUserId(value) {
  return Number.isInteger(value) && value > 0
}

export function parseShareUserIds(body) {
  const { userIds } = body ?? {}

  if (!Array.isArray(userIds) || !userIds.every(isUserId)) {
    return { error: 'Send the people to share with as a list of user ids.' }
  }

  const unique = [...new Set(userIds)]
  if (unique.length > MAX_SCHEDULE_SHARES) {
    return { error: `A scheduled query can be shared with up to ${MAX_SCHEDULE_SHARES} people.` }
  }

  return { value: unique }
}
