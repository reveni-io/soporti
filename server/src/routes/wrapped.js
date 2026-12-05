import { Router } from 'express'
import { getWrappedYear } from '../db/wrapped.js'
import { getAvailableWrappedEdition } from '../wrapped/settings.js'

const router = Router()

router.get('/availability', async (_req, res) => {
  try {
    const edition = await getAvailableWrappedEdition()

    res.json(edition ? { available: true, year: edition.year } : { available: false })
  } catch (err) {
    console.error('Failed to check whether a wrapped is available:', err)
    res.status(500).json({ error: 'Could not check the Wrapped.' })
  }
})

router.get('/', async (req, res) => {
  try {
    const edition = await getAvailableWrappedEdition()
    if (!edition) return res.status(404).json({ error: 'There is no Wrapped to watch right now.' })

    const you = await getWrappedYear(req.user.id, { from: edition.from, to: edition.to, timeZone: edition.timeZone })

    res.json({ wrapped: { ...edition, you } })
  } catch (err) {
    console.error('Failed to load the wrapped:', err)
    res.status(500).json({ error: 'Could not load your Wrapped.' })
  }
})

export default router
