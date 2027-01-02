import config from '../config.js'
import { getAuthenticatedLogin } from '../github/client.js'
import { getWebhookSecret } from '../github/settings.js'
import { createGithubWebhookRouter } from './webhook.js'
import { ReviewQueue } from './queue.js'
import { postReviewFailure, runReview } from './reviewer.js'
import { postMentionFailure, runMention } from './mention.js'
import { startThreadWatch, stopThreadWatch } from './thread-watch.js'
import { startReviewRecovery, stopReviewRecovery } from './review-recovery.js'
import { REVIEW_KIND_MENTION } from '../constants.js'

export function setupReviewWebhook(app, { logger = console } = {}) {
  const state = { reviewerLogin: config.review.reviewerLogin, resolving: null }

  const resolveReviewerLogin = () => {
    if (state.reviewerLogin) return Promise.resolve(state.reviewerLogin)
    if (state.resolving) return state.resolving

    state.resolving = getAuthenticatedLogin()
      .then(login => {
        state.reviewerLogin = login
        logger.log(`[review] Reviewer login resolved: ${login}, label: ${config.review.label}`)
        return login
      })
      .catch(err => {
        logger.error(`[review] Could not resolve the reviewer login (${err.message}); label trigger still active`)
        return null
      })
      .finally(() => {
        state.resolving = null
      })

    return state.resolving
  }

  const getReviewerLogin = () => {
    if (!state.reviewerLogin) resolveReviewerLogin()
    return state.reviewerLogin
  }

  const queue = new ReviewQueue({
    processor: (job, { signal, review }) => {
      const reviewerLogin = getReviewerLogin()

      if (job.kind === REVIEW_KIND_MENTION) return runMention(job, { logger, reviewerLogin, signal })

      return runReview(job, { logger, reviewerLogin, signal, review })
    },
    onAbandoned: job => {
      if (job.kind === REVIEW_KIND_MENTION) return postMentionFailure(job, logger)

      return postReviewFailure(job, { logger })
    },
    concurrency: config.review.concurrency,
    logger,
  })

  app.use(
    '/api/webhooks/github',
    createGithubWebhookRouter({
      getSecret: getWebhookSecret,
      label: config.review.label,
      reviewOnPush: config.review.reviewOnPush,
      pushDebounceMs: config.review.pushDebounceMs,
      getReviewerLogin,
      queue,
      logger,
    })
  )

  if (!state.reviewerLogin) {
    getWebhookSecret()
      .then(secret => {
        if (secret) resolveReviewerLogin()
      })
      .catch(() => {})
  }

  logger.log(`[review] GitHub webhook mounted at /api/webhooks/github, label: ${config.review.label}`)

  return {
    start() {
      queue.start()
      startThreadWatch({ loadReviewerLogin: resolveReviewerLogin, logger })
      startReviewRecovery({ loadReviewerLogin: resolveReviewerLogin, logger })
    },
    stop() {
      queue.stop()
      stopThreadWatch()
      stopReviewRecovery()
    },
  }
}
