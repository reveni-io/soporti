import { describe, it, expect, vi, beforeEach } from 'vitest'

const getSentryToken = vi.fn(async () => 'test-sentry-token')
const getSentryOrg = vi.fn(async () => 'test-org')
const isSentryConfigured = vi.fn(async () => true)
const getSentryIssueLimit = vi.fn(async () => 10)
vi.mock('./settings.js', () => ({
  getSentryToken,
  getSentryOrg,
  isSentryConfigured,
  getSentryIssueLimit,
}))

const mockFetch = vi.fn()
global.fetch = mockFetch

const { getIssue, searchIssues, listAlerts, isConfigured } = await import('./client.js')

function mockResponse(data, ok = true, status = 200, link = null) {
  return {
    ok,
    status,
    headers: { get: name => (name === 'link' ? link : null) },
    json: async () => data,
    text: async () => JSON.stringify(data),
  }
}

function nextLink(cursor, hasMore) {
  return `<https://sentry.io/api/0/organizations/test-org/workflows/?cursor=${cursor}>; rel="next"; results="${hasMore}"; cursor="${cursor}"`
}

function requestedUrl(call) {
  return new URL(mockFetch.mock.calls[call][0])
}

beforeEach(() => {
  getSentryToken.mockResolvedValue('test-sentry-token')
  getSentryOrg.mockResolvedValue('test-org')
  isSentryConfigured.mockResolvedValue(true)
  getSentryIssueLimit.mockResolvedValue(10)
})

describe('isConfigured', () => {
  it('mirrors the stored settings', async () => {
    expect(await isConfigured()).toBe(true)

    isSentryConfigured.mockResolvedValue(false)
    expect(await isConfigured()).toBe(false)
  })
})

describe('getIssue', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns formatted issue with stacktrace', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        id: '12345',
        shortId: 'APP-123',
        title: 'TypeError: null is not an object',
        status: 'unresolved',
        level: 'error',
        count: '42',
        userCount: 10,
        firstSeen: '2024-01-01',
        lastSeen: '2024-01-10',
        culprit: 'app.js in handleRequest',
        permalink: 'https://sentry.io/issues/12345/',
        assignedTo: { type: 'user', name: 'Alice' },
        project: { id: '4504060736831488', slug: 'frontend-merchants', name: 'frontend-merchants', platform: 'react' },
      })
    )

    mockFetch.mockResolvedValueOnce(
      mockResponse({
        message: 'TypeError: null is not an object',
        dateCreated: '2024-01-10T10:00:00Z',
        tags: [
          { key: 'level', value: 'error' },
          { key: 'environment', value: 'staging' },
        ],
        entries: [
          {
            type: 'exception',
            data: {
              values: [
                {
                  type: 'TypeError',
                  value: 'null is not an object',
                  stacktrace: {
                    frames: [
                      {
                        filename: 'app.js',
                        function: 'handleRequest',
                        lineNo: 42,
                        colNo: 10,
                        context: [[42, '  const x = null.foo;']],
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      })
    )

    const issue = await getIssue('12345')
    expect(issue.id).toBe('12345')
    expect(issue.shortId).toBe('APP-123')
    expect(issue.title).toContain('TypeError')
    expect(issue.assignee).toEqual({ type: 'user', name: 'Alice' })
    expect(issue.project).toEqual({ id: '4504060736831488', slug: 'frontend-merchants', name: 'frontend-merchants' })
    expect(issue.latestEvent).toEqual({
      environment: 'staging',
      message: 'TypeError: null is not an object',
      dateCreated: '2024-01-10T10:00:00Z',
    })
    expect(issue.stacktrace).toBeTruthy()
    expect(issue.stacktrace[0].frames[0].filename).toBe('app.js')
  })

  it('returns null stacktrace when event fetch fails', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        id: '123',
        shortId: 'APP-1',
        title: 'Error',
        status: 'unresolved',
        level: 'error',
        count: '1',
        userCount: 0,
        firstSeen: '',
        lastSeen: '',
        culprit: '',
        permalink: '',
        assignedTo: null,
      })
    )

    mockFetch.mockResolvedValueOnce(mockResponse({}, false, 404))

    const issue = await getIssue('123')
    expect(issue.stacktrace).toBeNull()
    expect(issue.assignee).toBeNull()
    expect(issue.project).toBeNull()
    expect(issue.latestEvent).toBeNull()
  })
})

describe('searchIssues', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns formatted issue list', async () => {
    mockFetch.mockResolvedValue(
      mockResponse([
        {
          id: '1',
          shortId: 'APP-1',
          title: 'Error 1',
          status: 'unresolved',
          count: '5',
          lastSeen: '2024-01-01',
          permalink: 'https://sentry.io/issues/1/',
        },
        {
          id: '2',
          shortId: 'APP-2',
          title: 'Error 2',
          status: 'resolved',
          count: '2',
          lastSeen: '2024-01-02',
          permalink: 'https://sentry.io/issues/2/',
        },
      ])
    )

    const results = await searchIssues('TypeError')
    expect(results.length).toBe(2)
    expect(results[0].shortId).toBe('APP-1')
    expect(results[1].status).toBe('resolved')
  })

  it('uses the configured default limit', async () => {
    getSentryIssueLimit.mockResolvedValue(25)
    mockFetch.mockResolvedValue(mockResponse([]))

    await searchIssues('TypeError')

    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(requestedUrl(0).searchParams.get('query')).toBe('TypeError')
    expect(requestedUrl(0).searchParams.get('limit')).toBe('25')
  })

  it('uses the limit asked for, capped at the maximum', async () => {
    mockFetch.mockResolvedValue(mockResponse([]))

    await searchIssues('TypeError', { limit: 30 })
    await searchIssues('TypeError', { limit: 500 })

    expect(requestedUrl(0).searchParams.get('limit')).toBe('30')
    expect(requestedUrl(1).searchParams.get('limit')).toBe('100')
    expect(getSentryIssueLimit).not.toHaveBeenCalled()
  })

  it('handles empty results', async () => {
    mockFetch.mockResolvedValue(mockResponse([]))
    const results = await searchIssues('nothing')
    expect(results).toEqual([])
  })
})

const FRONTEND_ALERT = {
  id: '1166893',
  name: '[PROD] Frontend-merchants issue',
  enabled: true,
  environment: 'production',
  config: { frequency: 5 },
  lastTriggered: '2026-12-02T12:25:56.799719Z',
  triggers: {
    logicType: 'any-short',
    conditions: [
      { type: 'first_seen_event', comparison: true, conditionResult: true },
      { type: 'regression_event', comparison: true, conditionResult: true },
      { type: 'event_frequency_count', comparison: { value: 0, interval: '1d' }, conditionResult: true },
      { type: 'event_unique_user_frequency_count', comparison: { value: 0, interval: '1h' }, conditionResult: true },
      { type: 'reappeared_event', comparison: true, conditionResult: true },
    ],
    actions: [],
  },
  actionFilters: [
    {
      logicType: 'all',
      conditions: [
        {
          type: 'event_attribute',
          comparison: { match: 'nc', value: '404', attribute: 'message' },
          conditionResult: true,
        },
        { type: 'event_attribute', comparison: { match: 'ns', attribute: 'user.email' }, conditionResult: true },
        { type: 'tagged_event', comparison: { key: 'browser', match: 'eq', value: 'Safari' }, conditionResult: true },
        { type: 'age_comparison', comparison: { time: 'hour', value: 1 }, conditionResult: false },
      ],
      actions: [
        {
          type: 'slack',
          config: { targetType: 'specific', targetDisplay: 'sentry', targetIdentifier: 'C036STLQZMM' },
          status: 'active',
        },
      ],
    },
  ],
  detectorIds: ['4878552'],
}

const BACKEND_ALERT = {
  id: '1045701',
  name: '[PROD] Backend issue',
  enabled: false,
  environment: null,
  config: {},
  triggers: { logicType: 'any', conditions: [] },
  actionFilters: [
    {
      logicType: 'all',
      conditions: [{ type: 'level', comparison: { level: 40, match: 'gte' }, conditionResult: false }],
      actions: [
        { type: 'email', config: { targetType: 'team', targetIdentifier: '1373849' } },
        { type: 'slack', config: { targetDisplay: '#alerts-prod' } },
      ],
    },
  ],
}

describe('listAlerts', () => {
  beforeEach(() => vi.clearAllMocks())

  it('describes when each alert fires, what it filters out and where it notifies', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse([FRONTEND_ALERT, BACKEND_ALERT]))

    const alerts = await listAlerts()

    expect(alerts).toEqual([
      {
        id: '1166893',
        name: '[PROD] Frontend-merchants issue',
        enabled: true,
        environment: 'production',
        frequencyMinutes: 5,
        lastTriggered: '2026-12-02T12:25:56.799719Z',
        url: 'https://test-org.sentry.io/monitors/alerts/1166893/',
        triggers: {
          match: 'any',
          conditions: [
            'a new issue is created',
            'a resolved issue regresses',
            'the issue has more than 0 events in 1d',
            'the issue affects more than 0 users in 1h',
            'an archived issue reappears',
          ],
        },
        filters: [
          {
            match: 'all',
            conditions: [
              'message does not contain "404"',
              'user.email is not set',
              'tag browser equals "Safari"',
              { type: 'age_comparison', comparison: { time: 'hour', value: 1 }, negated: true },
            ],
            notifications: [{ type: 'slack', target: '#sentry' }],
          },
        ],
      },
      {
        id: '1045701',
        name: '[PROD] Backend issue',
        enabled: false,
        environment: 'all environments',
        frequencyMinutes: null,
        lastTriggered: null,
        url: 'https://test-org.sentry.io/monitors/alerts/1045701/',
        triggers: { match: 'any', conditions: [] },
        filters: [
          {
            match: 'all',
            conditions: ['NOT (level is at least error)'],
            notifications: [
              { type: 'email', target: '1373849' },
              { type: 'slack', target: '#alerts-prod' },
            ],
          },
        ],
      },
    ])
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(requestedUrl(0).pathname).toBe('/api/0/organizations/test-org/workflows/')
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer test-sentry-token')
  })

  it('follows the next cursor until there are no more results', async () => {
    mockFetch
      .mockResolvedValueOnce(mockResponse([FRONTEND_ALERT], true, 200, nextLink('100:1:0', true)))
      .mockResolvedValueOnce(mockResponse([BACKEND_ALERT], true, 200, nextLink('100:2:0', false)))

    const alerts = await listAlerts()

    expect(alerts.map(alert => alert.id)).toEqual(['1166893', '1045701'])
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(requestedUrl(0).searchParams.get('cursor')).toBeNull()
    expect(requestedUrl(1).searchParams.get('cursor')).toBe('100:1:0')
  })

  it('filters by alert name, ignoring case', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse([FRONTEND_ALERT, BACKEND_ALERT]))

    const alerts = await listAlerts({ query: ' FRONTEND-merchants ' })

    expect(alerts.map(alert => alert.name)).toEqual(['[PROD] Frontend-merchants issue'])
  })

  it('skips alerts without a name when filtering by name', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse([{ ...BACKEND_ALERT, name: null }, FRONTEND_ALERT]))

    const alerts = await listAlerts({ query: 'frontend' })

    expect(alerts.map(alert => alert.id)).toEqual(['1166893'])
  })

  it('explains the missing scope when the token cannot read alerts', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse({ detail: 'You do not have permission' }, false, 403))

    await expect(listAlerts()).rejects.toThrow('alerts:read scope')
  })

  it('surfaces other API failures as they are', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse({ detail: 'boom' }, false, 500))

    await expect(listAlerts()).rejects.toThrow('failed (500)')
  })
})
