import { Router } from 'express'
import { getUsageStats, USAGE_WINDOW_DAYS } from '../db/stats.js'

const CACHE_TTL_MS = 5 * 60 * 1000

let cache = null

const router = Router()

export function _resetStatsCacheForTests() {
  cache = null
}

async function loadUsage() {
  try {
    return await getUsageStats()
  } catch (err) {
    console.error('Usage stats failed:', err?.message)
    return null
  }
}

router.get('/', async (_req, res) => {
  if (cache && cache.expiresAt > Date.now()) {
    return res.json({ stats: cache.stats })
  }

  const usage = await loadUsage()
  const stats = {
    windowDays: USAGE_WINDOW_DAYS,
    conversations: usage?.conversations ?? null,
    activeUsers: usage?.activeUsers ?? null,
  }

  if (usage) {
    cache = { stats, expiresAt: Date.now() + CACHE_TTL_MS }
  }

  res.json({ stats })
})

export default router
