import express from 'express'
import rateLimit from 'express-rate-limit'
import { verifySignature } from './signature.js'
import { detectPullRequestChange, detectTrigger } from './trigger.js'
import { recordPullRequestChange } from './pr-changes.js'
import { detectMention } from './mention-trigger.js'
import { detectFindingReply, recordFindingReply } from './finding-replies.js'
import { createIssueCommentReaction, createReviewCommentReaction } from '../github/client.js'
import { REVIEW_KIND_MENTION_COMMAND } from '../constants.js'

const MS_PER_SECOND = 1000
const DELIVERY_WINDOW_MS = 60 * MS_PER_SECOND
const DELIVERIES_PER_WINDOW = 600

function acknowledgeCommand(job, logger) {
  const react = job.channel === 'review_thread' ? createReviewCommentReaction : createIssueCommentReaction
  react(job.repoFullName, job.commentId, 'eyes').catch(err => {
    logger.warn(`[review] Could not react to the review command on ${job.dedupeKey} (${err.message})`)
  })
}

function describeDelay(job) {
  if (!(job.delayMs > 0)) return ''
  return ` to start in ${Math.round(job.delayMs / MS_PER_SECOND)}s unless a newer push replaces it`
}

export function createGithubWebhookRouter({
  getSecret,
  label,
  reviewOnPush = false,
  pushDebounceMs = 0,
  getReviewerLogin,
  queue,
  logger = console,
}) {
  const router = express.Router()

  async function handleDelivery(req, res) {
    let secret
    try {
      secret = await getSecret()
    } catch (err) {
      logger.error(`[review] Could not read the webhook secret: ${err.message}`)
      return res.status(503).json({ error: 'Webhook temporarily unavailable.' })
    }
    if (!secret) {
      return res.status(503).json({ error: 'PR reviews are not configured. Set the webhook secret in /admin.' })
    }

    const signatureHeader = req.get('x-hub-signature-256')

    if (!verifySignature({ secret, rawBody: req.body, signatureHeader })) {
      logger.warn(
        `[review] Webhook delivery rejected: invalid signature — likely a secret mismatch between GitHub and /admin. ` +
          `event=${req.get('x-github-event') ?? 'unknown'}, delivery=${req.get('x-github-delivery') ?? 'unknown'}`
      )
      return res.status(401).json({ error: 'Invalid signature.' })
    }

    let payload
    try {
      payload = JSON.parse(req.body.toString('utf8'))
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload.' })
    }

    const eventName = req.get('x-github-event')
    const reviewerLogin = getReviewerLogin()
    const change = detectPullRequestChange({ eventName, payload })
    const reply = detectFindingReply({ eventName, payload, reviewerLogin })

    if (change) await recordPullRequestChange(change, { logger, reviewerLogin })
    if (reply) await recordFindingReply(reply, { logger })

    const job =
      detectTrigger({ eventName, payload, reviewerLogin, label, reviewOnPush, pushDebounceMs }) ??
      detectMention({ eventName, payload, reviewerLogin })

    if (!job) {
      return res.status(202).json({ queued: false })
    }

    const result = await queue.enqueue(job)
    if (result.accepted) {
      if (job.kind === REVIEW_KIND_MENTION_COMMAND) acknowledgeCommand(job, logger)

      const superseding = result.superseded ? ' (superseding an older review of this PR)' : ''
      logger.log(`[review] Queued ${job.kind} for ${job.dedupeKey}${describeDelay(job)}${superseding}`)
      return res.status(202).json({ queued: true })
    }

    logger.log(`[review] Skipped ${job.dedupeKey} (${result.reason})`)
    return res.status(202).json({ queued: false, reason: result.reason })
  }

  const deliveryLimiter = rateLimit({
    windowMs: DELIVERY_WINDOW_MS,
    limit: DELIVERIES_PER_WINDOW,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many webhook deliveries. Please wait a moment.' },
  })

  router.post('/', deliveryLimiter, express.raw({ type: 'application/json', limit: '2mb' }), async (req, res) => {
    try {
      await handleDelivery(req, res)
    } catch (err) {
      logger.error('[review] Failed to handle the webhook delivery:', err)
      if (!res.headersSent) res.status(500).json({ error: 'Failed to handle the webhook delivery.' })
    }
  })

  return router
}
