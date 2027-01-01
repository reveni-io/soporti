import { getReviewActivity } from '../../../services/services.js'

export async function fetchWithActivity(token, fetchMain) {
  const [activity, main] = await Promise.all([getReviewActivity(token), fetchMain()])

  return { activity, main, clockOffsetMs: Date.parse(activity.now) - Date.now() }
}
