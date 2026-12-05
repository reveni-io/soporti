import { Router } from 'express'
import { getSetupStatus } from '../integrations/setup-status.js'

const router = Router()

router.get('/', async (_req, res) => {
  try {
    res.json({ status: await getSetupStatus() })
  } catch (err) {
    console.error('Failed to load the setup status:', err)
    res.status(500).json({ error: 'Failed to load the setup status.' })
  }
})

export default router
