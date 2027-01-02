import { Router } from 'express'
import config from '../config.js'
import { countNeedsAttention, dismissAttention } from '../db/pr-review-attention.js'
import { findReview, listReviewActivity, listReviewedPullRequests } from '../db/pr-review-list.js'
import { findPullRequest, findReviewedPullRequest } from '../db/pr-review-pull-request.js'
import { cancelReviewJob, moveReviewJobUp, saveReviewJob } from '../db/review-jobs.js'
import { getWebhookSecret } from '../github/settings.js'
import { getLangfuseSessionUrl } from '../langfuse/project.js'
import { refuseWhileImpersonating } from '../middleware/auth.js'
import { buildSoportiTrigger } from '../review/trigger.js'
import {
  PR_STATE_MERGED,
  PR_STATE_OPEN,
  REVIEWED_PR_TAB_ALL,
  REVIEWED_PR_TAB_ATTENTION,
  REVIEWED_PR_TAB_CLOSED,
  REVIEWED_PR_TAB_OPEN,
  REVIEW_REFUSED_FINISHED,
  REVIEW_REFUSED_NOT_FOUND,
  REVIEW_REFUSED_POSTING,
  REVIEW_REFUSED_STARTED,
  REVIEW_SEVERITIES,
  REVIEW_STATUS_DONE,
} from '../constants.js'

const ID_RE = /^\d{1,9}$/
const OWNER_RE = /^[A-Za-z0-9-]{1,39}$/
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/
const PAGE_RE = /^[1-9]\d{0,5}$/
const MAX_FILTER_LENGTH = 200
const PAGE_SIZE = 20
const TABS = [REVIEWED_PR_TAB_OPEN, REVIEWED_PR_TAB_ATTENTION, REVIEWED_PR_TAB_CLOSED, REVIEWED_PR_TAB_ALL]
const REFUSALS = {
  [REVIEW_REFUSED_NOT_FOUND]: { status: 404, error: 'Review not found.' },
  [REVIEW_REFUSED_FINISHED]: { status: 409, error: 'This review has already finished.' },
  [REVIEW_REFUSED_POSTING]: {
    status: 409,
    error: 'This review is already being posted on GitHub, so it can no longer be cancelled.',
  },
  [REVIEW_REFUSED_STARTED]: { status: 409, error: 'This review has already started.' },
}
const BUSY_ERROR = 'This pull request already has a review waiting or running.'

const router = Router()

function parseText(value, name) {
  if (value === undefined) return { value: '' }
  if (typeof value !== 'string' || value.length > MAX_FILTER_LENGTH) {
    return { error: `${name} must be a string of at most ${MAX_FILTER_LENGTH} characters.` }
  }

  return { value: value.trim() }
}

function parseTab(value = REVIEWED_PR_TAB_OPEN) {
  if (!TABS.includes(value)) return { error: `tab must be one of ${TABS.join(', ')}.` }

  return { value }
}

function parseSeverity(value = '') {
  if (value !== '' && !REVIEW_SEVERITIES.includes(value)) {
    return { error: `severity must be one of ${REVIEW_SEVERITIES.join(', ')}.` }
  }

  return { value }
}

function parsePage(value = '1') {
  if (typeof value !== 'string' || !PAGE_RE.test(value)) return { error: 'page must be a positive whole number.' }

  return { value: Number(value) }
}

function parseListQuery({ tab, page, q, repo, severity }) {
  const parsed = {
    tab: parseTab(tab),
    page: parsePage(page),
    query: parseText(q, 'q'),
    repo: parseText(repo, 'repo'),
    severity: parseSeverity(severity),
  }
  const failed = Object.values(parsed).find(result => result.error)

  if (failed) return { error: failed.error }

  return { value: Object.fromEntries(Object.entries(parsed).map(([name, result]) => [name, result.value])) }
}

function serverNow() {
  return new Date().toISOString()
}

router.get('/activity', async (_req, res) => {
  try {
    const [activity, webhookSecret] = await Promise.all([listReviewActivity(), getWebhookSecret()])

    res.json({
      now: serverNow(),
      concurrency: config.review.concurrency,
      webhookConfigured: Boolean(webhookSecret),
      ...activity,
    })
  } catch (err) {
    console.error('Failed to load the review activity:', err)
    res.status(500).json({ error: 'Failed to load the reviews in progress.' })
  }
})

router.get('/attention', async (_req, res) => {
  try {
    res.json({ count: await countNeedsAttention(new Date()) })
  } catch (err) {
    console.error('Failed to count the pull requests that need attention:', err)
    res.status(500).json({ error: 'Failed to count the pull requests that need attention.' })
  }
})

router.get('/', async (req, res) => {
  const { error, value: filters } = parseListQuery(req.query)

  if (error) return res.status(400).json({ error })

  try {
    const now = new Date()
    const list = await listReviewedPullRequests({ ...filters, pageSize: PAGE_SIZE, now })

    res.json({ now: now.toISOString(), page: filters.page, pageSize: PAGE_SIZE, ...list })
  } catch (err) {
    console.error('Failed to list the reviewed pull requests:', err)
    res.status(500).json({ error: 'Failed to load the pull requests.' })
  }
})

function parsePullRequestAddress({ owner, repo, number }) {
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo)) return { error: 'Invalid repository.' }
  if (!ID_RE.test(number)) return { error: 'Invalid pull request number.' }

  return { value: { repoFullName: `${owner}/${repo}`, prNumber: Number(number) } }
}

router.get('/:owner/:repo/:number', async (req, res) => {
  const { error, value: address } = parsePullRequestAddress(req.params)

  if (error) return res.status(400).json({ error })

  try {
    const pullRequest = await findReviewedPullRequest(address)

    if (!pullRequest) return res.status(404).json({ error: 'Pull request not found.' })

    res.json({ now: serverNow(), ...pullRequest })
  } catch (err) {
    console.error('Failed to load the reviewed pull request:', err)
    res.status(500).json({ error: 'Failed to load the pull request.' })
  }
})

function findLangfuseUrl({ status, startedAt, repoFullName, prNumber }) {
  if (!startedAt && status !== REVIEW_STATUS_DONE) return null

  return getLangfuseSessionUrl(`${repoFullName}#${prNumber}`)
}

router.get('/:id', async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(400).json({ error: 'Invalid review ID.' })

  try {
    const review = await findReview(Number(req.params.id))

    if (!review) return res.status(404).json({ error: 'Review not found.' })

    res.json({ now: serverNow(), review: { ...review, langfuseUrl: await findLangfuseUrl(review) } })
  } catch (err) {
    console.error('Failed to load the review:', err)
    res.status(500).json({ error: 'Failed to load the review.' })
  }
})

function adminName(user) {
  return user.name || user.email
}

function refuse(res, refused) {
  const { status, error } = REFUSALS[refused]

  return res.status(status).json({ error })
}

router.post('/:id/cancel', refuseWhileImpersonating, async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(400).json({ error: 'Invalid review ID.' })

  try {
    const result = await cancelReviewJob(Number(req.params.id), adminName(req.user))

    if (result.refused) return refuse(res, result.refused)

    res.json({ cancelled: true })
  } catch (err) {
    console.error('Failed to cancel the review:', err)
    res.status(500).json({ error: 'Failed to cancel the review.' })
  }
})

router.post('/:id/move-up', refuseWhileImpersonating, async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(400).json({ error: 'Invalid review ID.' })

  try {
    const result = await moveReviewJobUp(Number(req.params.id), adminName(req.user))

    if (result.refused) return refuse(res, result.refused)

    res.json({ moved: true })
  } catch (err) {
    console.error('Failed to move the review up:', err)
    res.status(500).json({ error: 'Failed to move the review up.' })
  }
})

function parseNoticeAt(value) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return { error: 'noticeAt must be a date.' }

  return { value: new Date(value) }
}

router.post('/:owner/:repo/:number/dismiss', refuseWhileImpersonating, async (req, res) => {
  const { error, value: address } = parsePullRequestAddress(req.params)

  if (error) return res.status(400).json({ error })

  const noticeAt = parseNoticeAt(req.body?.noticeAt)

  if (noticeAt.error) return res.status(400).json({ error: noticeAt.error })

  try {
    const now = new Date()
    const until = noticeAt.value < now ? noticeAt.value : now
    const isDismissed = await dismissAttention(address, { until, by: adminName(req.user) })

    if (!isDismissed) return res.status(404).json({ error: 'Pull request not found.' })

    res.json({ dismissed: true })
  } catch (err) {
    console.error('Failed to dismiss the notice of the pull request:', err)
    res.status(500).json({ error: 'Failed to dismiss the notice.' })
  }
})

function describeClosed(state) {
  return state === PR_STATE_MERGED ? 'This pull request is already merged.' : 'This pull request is already closed.'
}

router.post('/:owner/:repo/:number/reviews', refuseWhileImpersonating, async (req, res) => {
  const { error, value: address } = parsePullRequestAddress(req.params)

  if (error) return res.status(400).json({ error })

  try {
    const pullRequest = await findPullRequest(address)

    if (!pullRequest) return res.status(404).json({ error: 'Pull request not found.' })
    if (pullRequest.state && pullRequest.state !== PR_STATE_OPEN) {
      return res.status(409).json({ error: describeClosed(pullRequest.state) })
    }

    const result = await saveReviewJob(buildSoportiTrigger(pullRequest, adminName(req.user)), { isExclusive: true })

    if (!result.accepted) return res.status(409).json({ error: BUSY_ERROR })

    res.status(202).json({ queued: true })
  } catch (err) {
    console.error('Failed to ask for a review:', err)
    res.status(500).json({ error: 'Failed to ask for a review.' })
  }
})

export default router
