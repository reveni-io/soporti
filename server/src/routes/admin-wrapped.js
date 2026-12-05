import { Router } from 'express'
import { parseVisibleUntil, parseWrappedEdition } from '../wrapped/edition-schema.js'
import {
  getWrappedEdition,
  getWrappedVisibleUntil,
  setWrappedEdition,
  setWrappedVisibleUntil,
} from '../wrapped/settings.js'

const router = Router()

router.get('/', async (_req, res) => {
  try {
    const [edition, visibleUntil] = await Promise.all([getWrappedEdition(), getWrappedVisibleUntil()])

    res.json({ edition, visibleUntil: visibleUntil ?? '' })
  } catch (err) {
    console.error('Failed to read the wrapped settings:', err)
    res.status(500).json({ error: 'Failed to read the Wrapped settings.' })
  }
})

router.put('/edition', async (req, res) => {
  const { value, error } = parseWrappedEdition(req.body?.edition)
  if (error) return res.status(400).json({ error })

  try {
    await setWrappedEdition(value)
    res.json({ edition: value })
  } catch (err) {
    console.error('Failed to save the wrapped edition:', err)
    res.status(500).json({ error: 'Failed to save the Wrapped edition.' })
  }
})

router.put('/visible-until', async (req, res) => {
  const { value, error } = parseVisibleUntil(req.body?.visibleUntil)
  if (error) return res.status(400).json({ error })

  try {
    await setWrappedVisibleUntil(value)
    res.json({ visibleUntil: value ?? '' })
  } catch (err) {
    console.error('Failed to save the wrapped end date:', err)
    res.status(500).json({ error: 'Failed to save the Wrapped end date.' })
  }
})

export default router
