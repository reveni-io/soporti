import { Router } from 'express'
import config from '../config.js'
import { findReview, listReviewActivity, listReviewedPullRequests } from '../db/pr-review-list.js'
import { findReviewedPullRequest } from '../db/pr-review-pull-request.js'
import { getWebhookSecret } from '../github/settings.js'
import { REVIEWED_PR_TAB_ALL, REVIEWED_PR_TAB_CLOSED, REVIEWED_PR_TAB_OPEN, REVIEW_SEVERITIES } from '../constants.js'

const ID_RE = /^\d{1,9}$/
const OWNER_RE = /^[A-Za-z0-9-]{1,39}$/
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/
const PAGE_RE = /^[1-9]\d{0,5}$/
const MAX_FILTER_LENGTH = 200
const PAGE_SIZE = 20
const TABS = [REVIEWED_PR_TAB_OPEN, REVIEWED_PR_TAB_CLOSED, REVIEWED_PR_TAB_ALL]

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

router.get('/', async (req, res) => {
  const { error, value: filters } = parseListQuery(req.query)

  if (error) return res.status(400).json({ error })

  try {
    const list = await listReviewedPullRequests({ ...filters, pageSize: PAGE_SIZE })

    res.json({ now: serverNow(), page: filters.page, pageSize: PAGE_SIZE, ...list })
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

router.get('/:id', async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(400).json({ error: 'Invalid review ID.' })

  try {
    const review = await findReview(Number(req.params.id))

    if (!review) return res.status(404).json({ error: 'Review not found.' })

    res.json({ now: serverNow(), review })
  } catch (err) {
    console.error('Failed to load the review:', err)
    res.status(500).json({ error: 'Failed to load the review.' })
  }
})

export default router
