import { isShutdownBegun } from './active-runs.js'

const RETRY_AFTER_SECONDS = '5'

export function rejectNewWork(_req, res, next) {
  if (!isShutdownBegun()) return next()

  res.set('Connection', 'close')
  res.set('Retry-After', RETRY_AFTER_SECONDS)
  res.status(503).json({ error: 'The server is restarting. Try again in a few seconds.' })
}
