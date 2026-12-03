import { getSentryToken, getSentryOrg, getSentryIssueLimit, isSentryConfigured } from './settings.js'
import { MAX_SENTRY_ISSUE_LIMIT } from '../constants.js'

const BASE_URL = 'https://sentry.io/api/0'
const ALERTS_PAGE_SIZE = 100
const MAX_ALERT_PAGES = 10
const FORBIDDEN_STATUS = 403
const NEXT_PAGE_RE = /rel="next"; results="true"; cursor="([^"]+)"/
const ALERTS_SCOPE_MESSAGE =
  'The Sentry auth token cannot read alerts. Create one with the alerts:read scope and save it in the admin panel (Sentry section).'

const LOGIC_LABELS = { 'any-short': 'any', any: 'any', all: 'all', none: 'none' }
const MATCH_LABELS = {
  eq: 'equals',
  ne: 'does not equal',
  co: 'contains',
  nc: 'does not contain',
  sw: 'starts with',
  ew: 'ends with',
  is: 'is set',
  ns: 'is not set',
  gte: 'is at least',
  lte: 'is at most',
  gt: 'is greater than',
  lt: 'is less than',
}
const VALUELESS_MATCHES = new Set(['is', 'ns'])
const LEVEL_NAMES = { 10: 'debug', 20: 'info', 30: 'warning', 40: 'error', 50: 'fatal' }

const CONDITION_DESCRIBERS = {
  first_seen_event: () => 'a new issue is created',
  regression_event: () => 'a resolved issue regresses',
  reappeared_event: () => 'an archived issue reappears',
  event_frequency_count: ({ value, interval }) => `the issue has more than ${value} events in ${interval}`,
  event_unique_user_frequency_count: ({ value, interval }) => {
    return `the issue affects more than ${value} users in ${interval}`
  },
  event_attribute: describeAttributeCondition,
  tagged_event: ({ key, match, value }) => describeAttributeCondition({ attribute: `tag ${key}`, match, value }),
  level: ({ match, level }) => `level ${MATCH_LABELS[match] ?? match} ${LEVEL_NAMES[level] ?? level}`,
}

async function send(method, path) {
  const token = await getSentryToken()
  if (!token) {
    throw new Error(
      'Sentry is not configured. Set the auth token and organization in the admin panel (Sentry section).'
    )
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })

  if (!res.ok) {
    const text = await res.text()
    const error = new Error(`Sentry API ${method} ${path} failed (${res.status}): ${text}`)
    error.status = res.status
    throw error
  }

  return res
}

async function request(method, path) {
  const res = await send(method, path)
  return res.json()
}

function extractStacktrace(event) {
  if (!event) return null

  const exception = event.entries?.find(e => e.type === 'exception')
  if (!exception) return null

  const values = exception.data?.values || []
  return values.map(v => {
    const frames = (v.stacktrace?.frames || []).slice(-10).map(f => ({
      filename: f.filename,
      function: f.function,
      lineNo: f.lineNo,
      colNo: f.colNo,
      context: f.context,
    }))
    return {
      type: v.type,
      value: v.value,
      frames,
    }
  })
}

async function fetchLatestEvent(org, issueId) {
  try {
    return await request('GET', `/organizations/${org}/issues/${issueId}/events/latest/`)
  } catch {
    return null
  }
}

function summarizeEvent(event) {
  if (!event) return null

  const environment = event.tags?.find(tag => tag.key === 'environment')?.value ?? null

  return { environment, message: event.message || event.title || null, dateCreated: event.dateCreated ?? null }
}

export async function getIssue(issueId) {
  const org = await getSentryOrg()
  const issue = await request('GET', `/organizations/${org}/issues/${issueId}/`)

  const event = await fetchLatestEvent(org, issueId)

  return {
    id: issue.id,
    shortId: issue.shortId,
    title: issue.title,
    status: issue.status,
    level: issue.level,
    count: issue.count,
    userCount: issue.userCount,
    project: issue.project ? { id: issue.project.id, slug: issue.project.slug, name: issue.project.name } : null,
    firstSeen: issue.firstSeen,
    lastSeen: issue.lastSeen,
    culprit: issue.culprit,
    permalink: issue.permalink,
    assignee: issue.assignedTo
      ? {
          type: issue.assignedTo.type,
          name: issue.assignedTo.name,
        }
      : null,
    latestEvent: summarizeEvent(event),
    stacktrace: extractStacktrace(event),
  }
}

async function resolveIssueLimit(limit) {
  if (!limit) return getSentryIssueLimit()

  return Math.min(limit, MAX_SENTRY_ISSUE_LIMIT)
}

export async function searchIssues(query, { limit } = {}) {
  const org = await getSentryOrg()
  const params = new URLSearchParams({ query, limit: String(await resolveIssueLimit(limit)) })
  const issues = await request('GET', `/organizations/${org}/issues/?${params}`)

  return (issues || []).map(i => ({
    id: i.id,
    shortId: i.shortId,
    title: i.title,
    status: i.status,
    count: i.count,
    lastSeen: i.lastSeen,
    permalink: i.permalink,
  }))
}

function describeAttributeCondition({ attribute, match, value }) {
  const label = `${attribute} ${MATCH_LABELS[match] ?? match}`

  if (VALUELESS_MATCHES.has(match)) return label

  return `${label} "${value}"`
}

function describeCondition(condition) {
  const describe = CONDITION_DESCRIBERS[condition.type]
  if (!describe)
    return { type: condition.type, comparison: condition.comparison, negated: condition.conditionResult === false }

  const description = describe(condition.comparison ?? {})
  if (condition.conditionResult === false) return `NOT (${description})`

  return description
}

function describeConditionGroup(group) {
  return {
    match: LOGIC_LABELS[group?.logicType] ?? group?.logicType ?? 'all',
    conditions: (group?.conditions ?? []).map(describeCondition),
  }
}

function describeAction(action) {
  const target = action.config?.targetDisplay ?? action.config?.targetIdentifier ?? null

  if (action.type === 'slack' && target && !target.startsWith('#')) return { type: action.type, target: `#${target}` }

  return { type: action.type, target }
}

function formatAlert(workflow, org) {
  return {
    id: workflow.id,
    name: workflow.name,
    enabled: workflow.enabled,
    environment: workflow.environment ?? 'all environments',
    frequencyMinutes: workflow.config?.frequency ?? null,
    lastTriggered: workflow.lastTriggered ?? null,
    url: `https://${org}.sentry.io/monitors/alerts/${workflow.id}/`,
    triggers: describeConditionGroup(workflow.triggers),
    filters: (workflow.actionFilters ?? []).map(group => ({
      ...describeConditionGroup(group),
      notifications: (group.actions ?? []).map(describeAction),
    })),
  }
}

function nextCursor(res) {
  return res.headers.get('link')?.match(NEXT_PAGE_RE)?.[1] ?? null
}

async function fetchWorkflowPage(org, cursor) {
  const params = new URLSearchParams({ per_page: String(ALERTS_PAGE_SIZE) })
  if (cursor) params.set('cursor', cursor)

  try {
    const res = await send('GET', `/organizations/${org}/workflows/?${params}`)
    return { workflows: await res.json(), cursor: nextCursor(res) }
  } catch (err) {
    if (err.status === FORBIDDEN_STATUS) throw new Error(ALERTS_SCOPE_MESSAGE, { cause: err })
    throw err
  }
}

async function fetchAllWorkflows(org) {
  const workflows = []
  let cursor = null

  for (let page = 0; page < MAX_ALERT_PAGES; page++) {
    const result = await fetchWorkflowPage(org, cursor)
    workflows.push(...result.workflows)
    cursor = result.cursor
    if (!cursor) break
  }

  return workflows
}

export async function listAlerts({ query } = {}) {
  const org = await getSentryOrg()
  const workflows = await fetchAllWorkflows(org)
  const needle = query?.trim().toLowerCase()
  const matching = needle
    ? workflows.filter(workflow => (workflow.name ?? '').toLowerCase().includes(needle))
    : workflows

  return matching.map(workflow => formatAlert(workflow, org))
}

export async function isConfigured() {
  return isSentryConfigured()
}
