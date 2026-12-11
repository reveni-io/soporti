import { Router } from 'express'
import { recordImpersonation } from '../db/impersonations.js'
import { findUserById } from '../db/users.js'
import { createImpersonationSession } from '../middleware/auth.js'

const router = Router()

function parseUserId(value) {
  if (!Number.isSafeInteger(value) || value < 1) return { error: '"userId" must be the ID of a user.' }

  return { value }
}

router.post('/', async (req, res) => {
  if (req.apiKey) return res.status(403).json({ error: 'API keys cannot impersonate users.' })

  const { error, value: userId } = parseUserId(req.body?.userId)
  if (error) return res.status(400).json({ error })

  try {
    const user = await findUserById(userId)
    if (!user) return res.status(404).json({ error: 'User not found.' })
    if (user.role === 'admin') return res.status(403).json({ error: 'Admins cannot be impersonated.' })

    await recordImpersonation({ adminId: req.user.id, userId })

    res.status(201).json({
      token: createImpersonationSession(user, req.user),
      user: { email: user.email, name: user.name, picture: user.picture, role: user.role },
    })
  } catch (err) {
    console.error('Failed to impersonate the user:', err)
    res.status(500).json({ error: 'Failed to impersonate the user.' })
  }
})

export default router
