import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const REVIEW_ACTIONS = [
  ['/api/admin/reviews/40/cancel', { id: '40' }],
  ['/api/admin/reviews/40/move-up', { id: '40' }],
  ['/api/admin/reviews/acme/shop/12/reviews', { owner: 'acme', repo: 'shop', number: '12' }],
]

const countAdmins = vi.fn()
const setAdminCredentials = vi.fn()
const createUserWithPassword = vi.fn()
const listUsers = vi.fn()
const findUserByEmail = vi.fn()
const hashPassword = vi.fn(async () => 'hashed')
const getAllowedDomains = vi.fn()
const setAllowedDomains = vi.fn()
const createSession = vi.fn(() => 'session-token')
const verifySetupCode = vi.fn(() => true)
const announceSetupCode = vi.fn()
let currentDbRole = 'admin'
const requireAdmin = vi.fn(async (req, res, next) => {
  if (currentDbRole !== 'admin') return res.status(403).json({ error: 'Admin access required.' })
  next()
})

vi.mock('../middleware/auth.js', () => ({ createSession, requireAdmin }))
vi.mock('../auth/password.js', async importOriginal => {
  const original = await importOriginal()
  return { ...original, hashPassword }
})
const getGithubToken = vi.fn()
const setGithubToken = vi.fn()
const getWebhookSecret = vi.fn()
const setWebhookSecret = vi.fn()
const getRepoCatalog = vi.fn()
const setRepoCatalog = vi.fn()
const getGithubWritesEnabled = vi.fn()
const setGithubWritesEnabled = vi.fn()

const getLlmProvider = vi.fn()
const setLlmProvider = vi.fn()
const getOpenAIApiKey = vi.fn()
const setOpenAIApiKey = vi.fn()
const getOpenAIModel = vi.fn()
const setOpenAIModel = vi.fn()
const getAnthropicApiKey = vi.fn()
const setAnthropicApiKey = vi.fn()
const getAnthropicModel = vi.fn()
const setAnthropicModel = vi.fn()
const getOpenRouterApiKey = vi.fn()
const setOpenRouterApiKey = vi.fn()
const getOpenRouterModel = vi.fn()
const setOpenRouterModel = vi.fn()
const getReasoningEffort = vi.fn()
const setReasoningEffort = vi.fn()
const getChannelSelection = vi.fn()
const setChannelProvider = vi.fn()
const setChannelModel = vi.fn()
const isChannelConfigured = vi.fn()

const getAuthMethods = vi.fn()
const setAuthMethods = vi.fn()

const getGoogleClientId = vi.fn()
const getGoogleClientSecret = vi.fn()
const setGoogleClientSecret = vi.fn()
const setGoogleClientId = vi.fn()

const getDriveCredentials = vi.fn()
const setDriveCredentials = vi.fn()

const getNotionToken = vi.fn()
const setNotionToken = vi.fn()
const getNotionIndexStatus = vi.fn()
const resetNotionIndex = vi.fn()
const getShortcutToken = vi.fn()
const setShortcutToken = vi.fn()
const getShortcutWritesEnabled = vi.fn(async () => false)
const setShortcutWritesEnabled = vi.fn()

const getFigmaToken = vi.fn()
const setFigmaToken = vi.fn()
const getFigmaCommentsEnabled = vi.fn(async () => false)
const setFigmaCommentsEnabled = vi.fn()

const getSentryToken = vi.fn()
const setSentryToken = vi.fn()
const getSentryOrg = vi.fn()
const setSentryOrg = vi.fn()
const getSentryIssueLimit = vi.fn()
const setSentryIssueLimit = vi.fn()
const getLangfuseConfig = vi.fn()
const setLangfusePublicKey = vi.fn()
const setLangfuseSecretKey = vi.fn()
const setLangfuseHost = vi.fn()
const setLangfuseMetadataOnly = vi.fn()
const getLastExportError = vi.fn()
const resetExportFailure = vi.fn()
const getBetterstackApiToken = vi.fn()
const setBetterstackApiToken = vi.fn()
const getBetterstackConnectHost = vi.fn()
const setBetterstackConnectHost = vi.fn()
const getBetterstackUsername = vi.fn()
const setBetterstackUsername = vi.fn()
const getBetterstackPassword = vi.fn()
const setBetterstackPassword = vi.fn()

const getHelpjuiceApiKey = vi.fn()
const setHelpjuiceApiKey = vi.fn()
const getHelpjuiceAccount = vi.fn()
const setHelpjuiceAccount = vi.fn()

const getShopifyTokenUrl = vi.fn()
const setShopifyTokenUrl = vi.fn()
const getShopifyTokenAuthorization = vi.fn()
const setShopifyTokenAuthorization = vi.fn()

const getSlackBotToken = vi.fn()
const setSlackBotToken = vi.fn()
const getSlackAppToken = vi.fn()
const setSlackAppToken = vi.fn()
const getSlackSigningSecret = vi.fn()
const setSlackSigningSecret = vi.fn()
const restartSlackBot = vi.fn(async () => null)

const listSubagents = vi.fn()
const createSubagent = vi.fn()
const updateSubagent = vi.fn()
const deleteSubagent = vi.fn()
const isShortcutConfigured = vi.fn()
const isSentryConfigured = vi.fn()
const isDriveConfigured = vi.fn()
const isNotionConfigured = vi.fn()
const isHelpjuiceConfigured = vi.fn()
const isPostgresConfigured = vi.fn()
const isBetterstackConfigured = vi.fn()
const isAwsConfigured = vi.fn()
const isGranolaConfigured = vi.fn()
const isGmailConfigured = vi.fn()
const isGoogleCalendarConfigured = vi.fn()
const isShopifyConfigured = vi.fn()
const isFigmaConfigured = vi.fn()
const isZendeskConfigured = vi.fn()
const isSendcloudConfigured = vi.fn()
const isHubspotConfigured = vi.fn()
const isSlackConfigured = vi.fn()
const isWebSearchConfigured = vi.fn()
const INTEGRATION_CHECK_MOCKS = [
  isShortcutConfigured,
  isSentryConfigured,
  isDriveConfigured,
  isNotionConfigured,
  isHelpjuiceConfigured,
  isPostgresConfigured,
  isBetterstackConfigured,
  isAwsConfigured,
  isGranolaConfigured,
  isGmailConfigured,
  isGoogleCalendarConfigured,
  isShopifyConfigured,
  isFigmaConfigured,
  isZendeskConfigured,
  isSendcloudConfigured,
  isHubspotConfigured,
  isSlackConfigured,
  isWebSearchConfigured,
]

vi.mock('../auth/setup-code.js', () => ({ verifySetupCode, announceSetupCode }))
vi.mock('../auth/allowed-domains.js', () => ({ getAllowedDomains, setAllowedDomains }))
vi.mock('../auth/auth-methods.js', () => ({ getAuthMethods, setAuthMethods }))
vi.mock('../auth/google-settings.js', () => ({
  getGoogleClientId,
  setGoogleClientId,
  getGoogleClientSecret,
  setGoogleClientSecret,
}))
vi.mock('../google-drive/settings.js', () => ({ getDriveCredentials, setDriveCredentials, isDriveConfigured }))
vi.mock('../notion/settings.js', () => ({ getNotionToken, setNotionToken, isNotionConfigured }))
vi.mock('../notion/index-sync.js', () => ({ getNotionIndexStatus, resetNotionIndex }))
vi.mock('../figma/settings.js', () => ({
  getFigmaToken,
  setFigmaToken,
  getFigmaCommentsEnabled,
  setFigmaCommentsEnabled,
  isFigmaConfigured,
}))
vi.mock('../shortcut/settings.js', () => ({
  getShortcutToken,
  setShortcutToken,
  getShortcutWritesEnabled,
  setShortcutWritesEnabled,
  isShortcutConfigured,
}))
vi.mock('../sentry/settings.js', () => ({
  getSentryToken,
  setSentryToken,
  getSentryOrg,
  setSentryOrg,
  getSentryIssueLimit,
  setSentryIssueLimit,
  isSentryConfigured,
}))
vi.mock('../betterstack/settings.js', () => ({
  getBetterstackApiToken,
  setBetterstackApiToken,
  getBetterstackConnectHost,
  setBetterstackConnectHost,
  getBetterstackUsername,
  setBetterstackUsername,
  getBetterstackPassword,
  setBetterstackPassword,
  isBetterstackConfigured,
}))
vi.mock('../langfuse/settings.js', () => ({
  getLangfuseConfig,
  setLangfusePublicKey,
  setLangfuseSecretKey,
  setLangfuseHost,
  setLangfuseMetadataOnly,
}))
vi.mock('../langfuse/client.js', () => ({ getLastExportError, resetExportFailure }))
vi.mock('../helpjuice/settings.js', () => ({
  getHelpjuiceApiKey,
  setHelpjuiceApiKey,
  getHelpjuiceAccount,
  setHelpjuiceAccount,
  isHelpjuiceConfigured,
}))
vi.mock('../postgres/settings.js', () => ({ isPostgresConfigured }))
const postgresRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-postgres.js', async () => {
  const { Router } = await import('express')
  const postgresRouter = Router()
  postgresRouter.get('/', postgresRouteReached)
  postgresRouter.post('/connections', postgresRouteReached)
  postgresRouter.put('/connections/:id', postgresRouteReached)
  postgresRouter.delete('/connections/:id', postgresRouteReached)
  postgresRouter.put('/max-rows', postgresRouteReached)
  return { default: postgresRouter }
})
vi.mock('../shopify/settings.js', () => ({
  getShopifyTokenUrl,
  setShopifyTokenUrl,
  getShopifyTokenAuthorization,
  setShopifyTokenAuthorization,
  STORE_PLACEHOLDER: '{{store}}',
}))
vi.mock('../slack/settings.js', () => ({
  getSlackBotToken,
  setSlackBotToken,
  getSlackAppToken,
  setSlackAppToken,
  getSlackSigningSecret,
  setSlackSigningSecret,
  isSlackConfigured,
}))
vi.mock('../slack/bot.js', () => ({ restartSlackBot }))
vi.mock('../github/settings.js', () => ({
  getGithubToken,
  setGithubToken,
  getWebhookSecret,
  setWebhookSecret,
  getRepoCatalog,
  setRepoCatalog,
  getGithubWritesEnabled,
  setGithubWritesEnabled,
}))
vi.mock('../llm/settings.js', () => ({
  getLlmProvider,
  setLlmProvider,
  getOpenAIApiKey,
  setOpenAIApiKey,
  getOpenAIModel,
  setOpenAIModel,
  getAnthropicApiKey,
  setAnthropicApiKey,
  getAnthropicModel,
  setAnthropicModel,
  getOpenRouterApiKey,
  setOpenRouterApiKey,
  getOpenRouterModel,
  setOpenRouterModel,
  getReasoningEffort,
  setReasoningEffort,
  getChannelSelection,
  setChannelProvider,
  setChannelModel,
}))
vi.mock('../llm/model.js', () => ({ isChannelConfigured }))
vi.mock('../llm/registry.js', () => ({
  DEFAULT_PROVIDER: 'openai',
  isKnownProvider: id => id === 'openai' || id === 'anthropic' || id === 'openrouter',
  listProviders: () => [
    { id: 'openai', label: 'OpenAI' },
    { id: 'anthropic', label: 'Anthropic' },
    { id: 'openrouter', label: 'OpenRouter' },
  ],
}))
vi.mock('../db/users.js', () => ({
  countAdmins,
  setAdminCredentials,
  createUserWithPassword,
  listUsers,
  findUserByEmail,
}))

vi.mock('../db/subagents.js', () => ({ listSubagents, createSubagent, updateSubagent, deleteSubagent }))

const getMainAgentTools = vi.fn(async () => null)
const setMainAgentTools = vi.fn(async () => {})
vi.mock('../agent/settings.js', () => ({ getMainAgentTools, setMainAgentTools }))
vi.mock('../granola/settings.js', () => ({ isGranolaConfigured }))
vi.mock('../google-workspace/settings.js', () => ({ isGmailConfigured, isGoogleCalendarConfigured }))
vi.mock('../zendesk/settings.js', () => ({ isZendeskConfigured }))
vi.mock('../sendcloud/settings.js', () => ({ isSendcloudConfigured }))
vi.mock('../aws/settings.js', () => ({ isAwsConfigured }))
const awsRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-aws.js', async () => {
  const { Router } = await import('express')
  const awsRouter = Router()
  awsRouter.get('/', awsRouteReached)
  awsRouter.put('/enabled', awsRouteReached)
  awsRouter.put('/region', awsRouteReached)
  awsRouter.put('/access-key', awsRouteReached)
  awsRouter.put('/role-arn', awsRouteReached)
  awsRouter.put('/accounts', awsRouteReached)
  awsRouter.post('/test', awsRouteReached)
  return { default: awsRouter }
})
const sendcloudRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-sendcloud.js', async () => {
  const { Router } = await import('express')
  const sendcloudRouter = Router()
  sendcloudRouter.get('/', sendcloudRouteReached)
  sendcloudRouter.post('/accounts', sendcloudRouteReached)
  sendcloudRouter.delete('/accounts/:id', sendcloudRouteReached)
  return { default: sendcloudRouter }
})
vi.mock('../hubspot/settings.js', () => ({ isHubspotConfigured }))
vi.mock('../web-search/client.js', () => ({ isConfigured: isWebSearchConfigured }))
const webSearchRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-web-search.js', async () => {
  const { Router } = await import('express')
  const webSearchRouter = Router()
  webSearchRouter.get('/', webSearchRouteReached)
  webSearchRouter.put('/provider', webSearchRouteReached)
  webSearchRouter.put('/providers/:provider/api-key', webSearchRouteReached)
  return { default: webSearchRouter }
})
const hubspotRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-hubspot.js', async () => {
  const { Router } = await import('express')
  const hubspotRouter = Router()
  hubspotRouter.get('/', hubspotRouteReached)
  hubspotRouter.put('/token', hubspotRouteReached)
  hubspotRouter.put('/permissions', hubspotRouteReached)
  hubspotRouter.post('/test', hubspotRouteReached)
  return { default: hubspotRouter }
})

const reviewsRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-reviews.js', async () => {
  const { Router } = await import('express')
  const reviewsRouter = Router()
  reviewsRouter.get('/activity', reviewsRouteReached)
  reviewsRouter.get('/', reviewsRouteReached)
  reviewsRouter.get('/:id', reviewsRouteReached)
  reviewsRouter.post('/:id/cancel', reviewsRouteReached)
  reviewsRouter.post('/:id/move-up', reviewsRouteReached)
  reviewsRouter.post('/:owner/:repo/:number/reviews', reviewsRouteReached)
  return { default: reviewsRouter }
})

const setupStatusRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-setup-status.js', async () => {
  const { Router } = await import('express')
  const setupStatusRouter = Router()
  setupStatusRouter.get('/', setupStatusRouteReached)
  return { default: setupStatusRouter }
})
const videoRouteReached = vi.fn((_req, res) => res.json({ reached: true }))
vi.mock('./admin-video.js', async () => {
  const { Router } = await import('express')
  const videoRouter = Router()
  videoRouter.get('/', videoRouteReached)
  videoRouter.put('/provider', videoRouteReached)
  videoRouter.put('/model', videoRouteReached)
  videoRouter.put('/effort', videoRouteReached)
  return { default: videoRouter }
})
vi.mock('../shopify/client.js', () => ({ isConfigured: isShopifyConfigured }))
const REPO_TOOL_NAMES = new Set([
  'list_repos',
  'get_directory_contents',
  'get_file_contents',
  'search_code',
  'find_files',
  'git_log_file',
  'git_blame',
])

vi.mock('../agent/tools.js', async () => {
  const { INTEGRATION_TOOL_NAMES, REPO_WRITE_TOOL_NAMES } = await import('../agent/sources.js')

  return {
    REPO_TOOL_NAMES,
    SELECTABLE_TOOL_NAMES: new Set([
      ...REPO_TOOL_NAMES,
      ...REPO_WRITE_TOOL_NAMES,
      ...Object.values(INTEGRATION_TOOL_NAMES).flat(),
    ]),
  }
})

const adminRouter = (await import('./admin.js')).default

const app = express()
app.use(express.json())
app.use((req, _res, next) => {
  req.user = { id: 7, role: 'admin' }
  next()
})
app.use('/api/admin', adminRouter)

beforeEach(() => {
  countAdmins.mockReset()
  setAdminCredentials.mockReset()
  createUserWithPassword.mockReset()
  listUsers.mockReset()
  findUserByEmail.mockReset()
  getAllowedDomains.mockReset()
  setAllowedDomains.mockReset()
  hashPassword.mockClear()
  createSession.mockClear()
  verifySetupCode.mockClear()
  verifySetupCode.mockReturnValue(true)
  announceSetupCode.mockClear()
  getAuthMethods.mockReset()
  setAuthMethods.mockReset()
  getGoogleClientId.mockReset()
  setGoogleClientId.mockReset()
  getGoogleClientSecret.mockReset()
  setGoogleClientSecret.mockReset()
  getDriveCredentials.mockReset()
  setDriveCredentials.mockReset()
  getNotionToken.mockReset()
  setNotionToken.mockReset()
  resetNotionIndex.mockReset()
  getShortcutToken.mockReset()
  setShortcutToken.mockReset()
  getShortcutWritesEnabled.mockReset().mockResolvedValue(false)
  setShortcutWritesEnabled.mockReset().mockResolvedValue(undefined)
  getSentryToken.mockReset()
  setSentryToken.mockReset()
  getSentryOrg.mockReset()
  setSentryOrg.mockReset()
  getSentryIssueLimit.mockReset().mockResolvedValue(10)
  setSentryIssueLimit.mockReset().mockResolvedValue(undefined)
  getFigmaToken.mockReset()
  setFigmaToken.mockReset()
  getFigmaCommentsEnabled.mockReset().mockResolvedValue(false)
  setFigmaCommentsEnabled.mockReset().mockResolvedValue(undefined)
  getLangfuseConfig.mockReset()
  setLangfusePublicKey.mockReset()
  setLangfuseSecretKey.mockReset()
  setLangfuseHost.mockReset()
  setLangfuseMetadataOnly.mockReset()
  getLastExportError.mockReset().mockReturnValue(null)
  resetExportFailure.mockReset()
  getBetterstackApiToken.mockReset()
  setBetterstackApiToken.mockReset()
  getBetterstackConnectHost.mockReset()
  setBetterstackConnectHost.mockReset()
  getBetterstackUsername.mockReset()
  setBetterstackUsername.mockReset()
  getBetterstackPassword.mockReset()
  setBetterstackPassword.mockReset()
  getHelpjuiceApiKey.mockReset()
  setHelpjuiceApiKey.mockReset()
  getHelpjuiceAccount.mockReset()
  setHelpjuiceAccount.mockReset()
  postgresRouteReached.mockClear()
  getShopifyTokenUrl.mockReset()
  setShopifyTokenUrl.mockReset()
  getShopifyTokenAuthorization.mockReset()
  setShopifyTokenAuthorization.mockReset()
  getSlackBotToken.mockReset()
  setSlackBotToken.mockReset()
  getSlackAppToken.mockReset()
  setSlackAppToken.mockReset()
  getSlackSigningSecret.mockReset()
  setSlackSigningSecret.mockReset()
  restartSlackBot.mockReset()
  restartSlackBot.mockResolvedValue(null)
  getGithubToken.mockReset()
  setGithubToken.mockReset()
  getWebhookSecret.mockReset()
  setWebhookSecret.mockReset()
  getRepoCatalog.mockReset()
  setRepoCatalog.mockReset()
  getGithubWritesEnabled.mockReset()
  setGithubWritesEnabled.mockReset()
  getLlmProvider.mockReset()
  setLlmProvider.mockReset()
  getOpenAIApiKey.mockReset()
  setOpenAIApiKey.mockReset()
  getOpenAIModel.mockReset()
  setOpenAIModel.mockReset()
  getAnthropicApiKey.mockReset()
  setAnthropicApiKey.mockReset()
  getAnthropicModel.mockReset()
  setAnthropicModel.mockReset()
  getOpenRouterApiKey.mockReset()
  setOpenRouterApiKey.mockReset()
  getOpenRouterModel.mockReset()
  setOpenRouterModel.mockReset()
  getReasoningEffort.mockReset()
  setReasoningEffort.mockReset()
  getChannelSelection.mockReset()
  getChannelSelection.mockResolvedValue({ provider: null, model: null })
  setChannelProvider.mockReset()
  setChannelModel.mockReset()
  isChannelConfigured.mockReset()
  isChannelConfigured.mockResolvedValue(true)
  listSubagents.mockReset().mockResolvedValue([])
  createSubagent.mockReset()
  updateSubagent.mockReset()
  deleteSubagent.mockReset()
  for (const check of INTEGRATION_CHECK_MOCKS) check.mockReset().mockResolvedValue(false)
  currentDbRole = 'admin'
  sendcloudRouteReached.mockClear()
  reviewsRouteReached.mockClear()
  hubspotRouteReached.mockClear()
  webSearchRouteReached.mockClear()
  awsRouteReached.mockClear()
  videoRouteReached.mockClear()
  setupStatusRouteReached.mockClear()
})

describe('GET /api/admin/status', () => {
  it('reports whether an admin exists', async () => {
    countAdmins.mockResolvedValue(0)
    expect((await request(app).get('/api/admin/status')).body).toEqual({ adminExists: false })

    countAdmins.mockResolvedValue(2)
    expect((await request(app).get('/api/admin/status')).body).toEqual({ adminExists: true })
  })
})

describe('POST /api/admin/bootstrap', () => {
  const admin = { id: 1, email: 'boss@x.io', name: 'Boss', picture: null, role: 'admin' }

  it('creates the first admin and returns a session token', async () => {
    countAdmins.mockResolvedValue(0)
    setAdminCredentials.mockResolvedValue(admin)

    const res = await request(app)
      .post('/api/admin/bootstrap')
      .send({ email: 'boss@x.io', password: 'secret-password', name: 'Boss', setupCode: 'valid-code' })

    expect(res.status).toBe(201)
    expect(res.body.token).toBe('session-token')
    expect(res.body.user).toEqual({ email: 'boss@x.io', name: 'Boss', picture: null, role: 'admin' })
    expect(setAdminCredentials).toHaveBeenCalledWith({ email: 'boss@x.io', name: 'Boss', passwordHash: 'hashed' })
    expect(verifySetupCode).toHaveBeenCalledWith('valid-code')
  })

  it('rejects the bootstrap without a valid setup code and re-announces it', async () => {
    countAdmins.mockResolvedValue(0)
    verifySetupCode.mockReturnValue(false)

    const res = await request(app)
      .post('/api/admin/bootstrap')
      .send({ email: 'boss@x.io', password: 'secret-password', setupCode: 'wrong' })

    expect(res.status).toBe(403)
    expect(res.body.error).toContain('setup code')
    expect(announceSetupCode).toHaveBeenCalled()
    expect(setAdminCredentials).not.toHaveBeenCalled()
  })

  it('self-disables once an admin exists', async () => {
    countAdmins.mockResolvedValue(1)

    const res = await request(app)
      .post('/api/admin/bootstrap')
      .send({ email: 'other@x.io', password: 'secret-password' })

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('An admin account already exists.')
    expect(setAdminCredentials).not.toHaveBeenCalled()
  })

  it('rejects an invalid email and a weak password', async () => {
    countAdmins.mockResolvedValue(0)

    const badEmail = await request(app)
      .post('/api/admin/bootstrap')
      .send({ email: 'nope', password: 'secret-password' })
    expect(badEmail.status).toBe(400)

    const shortPassword = await request(app)
      .post('/api/admin/bootstrap')
      .send({ email: 'boss@x.io', password: 'short' })
    expect(shortPassword.status).toBe(400)
    expect(shortPassword.body.error).toMatch(/at least 8/)
  })

  it('rejects a non-string or oversized name', async () => {
    countAdmins.mockResolvedValue(0)

    const objectName = await request(app)
      .post('/api/admin/bootstrap')
      .send({ email: 'boss@x.io', password: 'secret-password', name: { $ne: null } })
    expect(objectName.status).toBe(400)

    const longName = await request(app)
      .post('/api/admin/bootstrap')
      .send({ email: 'boss@x.io', password: 'secret-password', name: 'n'.repeat(201) })
    expect(longName.status).toBe(400)
    expect(setAdminCredentials).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/users', () => {
  it('returns the user list for an admin', async () => {
    listUsers.mockResolvedValue([{ id: 1, email: 'a@x.io', role: 'admin', hasPassword: true }])

    const res = await request(app).get('/api/admin/users')

    expect(res.status).toBe(200)
    expect(res.body.users).toHaveLength(1)
  })

  it('rejects non-admins with 403 (DB role check)', async () => {
    currentDbRole = 'user'

    const res = await request(app).get('/api/admin/users')

    expect(res.status).toBe(403)
    expect(listUsers).not.toHaveBeenCalled()
  })
})

describe('/api/admin/config/sendcloud', () => {
  const SENDCLOUD_REQUESTS = [
    ['get', '/api/admin/config/sendcloud'],
    ['post', '/api/admin/config/sendcloud/accounts'],
    ['delete', '/api/admin/config/sendcloud/accounts/1'],
  ]

  it.each(SENDCLOUD_REQUESTS)(
    'rejects a non-admin %s %s with 403 before the Sendcloud routes',
    async (method, path) => {
      currentDbRole = 'user'

      const res = await request(app)[method](path)

      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'Admin access required.' })
      expect(sendcloudRouteReached).not.toHaveBeenCalled()
    }
  )

  it.each(SENDCLOUD_REQUESTS)('lets an admin %s %s reach the Sendcloud routes', async (method, path) => {
    const res = await request(app)[method](path)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(sendcloudRouteReached).toHaveBeenCalledTimes(1)
  })
})

describe('/api/admin/reviews', () => {
  const REVIEWS_PATHS = ['/api/admin/reviews', '/api/admin/reviews/activity', '/api/admin/reviews/40']

  it.each(REVIEWS_PATHS)('rejects a non-admin GET %s with 403 before the reviews routes', async path => {
    currentDbRole = 'user'

    const res = await request(app).get(path)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admin access required.' })
    expect(reviewsRouteReached).not.toHaveBeenCalled()
  })

  it.each(REVIEWS_PATHS)('lets an admin GET %s reach the reviews routes', async path => {
    const res = await request(app).get(path)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(reviewsRouteReached).toHaveBeenCalledTimes(1)
  })

  it.each(REVIEW_ACTIONS)('rejects a non-admin POST %s with 403 before the reviews routes', async path => {
    currentDbRole = 'user'

    const res = await request(app).post(path)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admin access required.' })
    expect(reviewsRouteReached).not.toHaveBeenCalled()
  })

  it.each(REVIEW_ACTIONS)('lets an admin POST %s reach the reviews routes', async (path, params) => {
    const res = await request(app).post(path)

    expect(res.status).toBe(200)
    expect(reviewsRouteReached).toHaveBeenCalledTimes(1)
    expect(reviewsRouteReached.mock.calls[0][0].params).toEqual(params)
  })
})

describe('/api/admin/setup-status', () => {
  it('rejects a non-admin with 403 before the setup status route', async () => {
    currentDbRole = 'user'

    const res = await request(app).get('/api/admin/setup-status')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admin access required.' })
    expect(setupStatusRouteReached).not.toHaveBeenCalled()
  })

  it('lets an admin reach the setup status route', async () => {
    const res = await request(app).get('/api/admin/setup-status')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(setupStatusRouteReached).toHaveBeenCalledTimes(1)
  })
})

describe('/api/admin/config/aws', () => {
  const AWS_REQUESTS = [
    ['get', '/api/admin/config/aws'],
    ['put', '/api/admin/config/aws/enabled'],
    ['put', '/api/admin/config/aws/region'],
    ['put', '/api/admin/config/aws/access-key'],
    ['put', '/api/admin/config/aws/role-arn'],
    ['put', '/api/admin/config/aws/accounts'],
    ['post', '/api/admin/config/aws/test'],
  ]

  it.each(AWS_REQUESTS)('rejects a non-admin %s %s with 403 before the AWS routes', async (method, path) => {
    currentDbRole = 'user'

    const res = await request(app)[method](path)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admin access required.' })
    expect(awsRouteReached).not.toHaveBeenCalled()
  })

  it.each(AWS_REQUESTS)('lets an admin %s %s reach the AWS routes', async (method, path) => {
    const res = await request(app)[method](path)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(awsRouteReached).toHaveBeenCalledTimes(1)
  })
})

describe('/api/admin/config/postgres', () => {
  const POSTGRES_REQUESTS = [
    ['get', '/api/admin/config/postgres'],
    ['post', '/api/admin/config/postgres/connections'],
    ['put', '/api/admin/config/postgres/connections/1'],
    ['delete', '/api/admin/config/postgres/connections/1'],
    ['put', '/api/admin/config/postgres/max-rows'],
  ]

  it.each(POSTGRES_REQUESTS)('rejects a non-admin %s %s with 403 before the database routes', async (method, path) => {
    currentDbRole = 'user'

    const res = await request(app)[method](path)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admin access required.' })
    expect(postgresRouteReached).not.toHaveBeenCalled()
  })

  it.each(POSTGRES_REQUESTS)('lets an admin %s %s reach the database routes', async (method, path) => {
    const res = await request(app)[method](path)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(postgresRouteReached).toHaveBeenCalledTimes(1)
  })
})

describe('/api/admin/config/hubspot', () => {
  const HUBSPOT_REQUESTS = [
    ['get', '/api/admin/config/hubspot'],
    ['put', '/api/admin/config/hubspot/token'],
    ['put', '/api/admin/config/hubspot/permissions'],
    ['post', '/api/admin/config/hubspot/test'],
  ]

  it.each(HUBSPOT_REQUESTS)('rejects a non-admin %s %s with 403 before the HubSpot routes', async (method, path) => {
    currentDbRole = 'user'

    const res = await request(app)[method](path)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admin access required.' })
    expect(hubspotRouteReached).not.toHaveBeenCalled()
  })

  it.each(HUBSPOT_REQUESTS)('lets an admin %s %s reach the HubSpot routes', async (method, path) => {
    const res = await request(app)[method](path)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(hubspotRouteReached).toHaveBeenCalledTimes(1)
  })
})

describe('/api/admin/config/web-search', () => {
  const WEB_SEARCH_REQUESTS = [
    ['get', '/api/admin/config/web-search'],
    ['put', '/api/admin/config/web-search/provider'],
    ['put', '/api/admin/config/web-search/providers/firecrawl/api-key'],
  ]

  it.each(WEB_SEARCH_REQUESTS)(
    'rejects a non-admin %s %s with 403 before the web search routes',
    async (method, path) => {
      currentDbRole = 'user'

      const res = await request(app)[method](path)

      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'Admin access required.' })
      expect(webSearchRouteReached).not.toHaveBeenCalled()
    }
  )

  it.each(WEB_SEARCH_REQUESTS)('lets an admin %s %s reach the web search routes', async (method, path) => {
    const res = await request(app)[method](path)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(webSearchRouteReached).toHaveBeenCalledTimes(1)
  })
})

describe('/api/admin/config/video', () => {
  const VIDEO_REQUESTS = [
    ['get', '/api/admin/config/video'],
    ['put', '/api/admin/config/video/provider'],
    ['put', '/api/admin/config/video/model'],
    ['put', '/api/admin/config/video/effort'],
  ]

  it.each(VIDEO_REQUESTS)('rejects a non-admin %s %s with 403 before the video routes', async (method, path) => {
    currentDbRole = 'user'

    const res = await request(app)[method](path)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admin access required.' })
    expect(videoRouteReached).not.toHaveBeenCalled()
  })

  it.each(VIDEO_REQUESTS)('lets an admin %s %s reach the video routes', async (method, path) => {
    const res = await request(app)[method](path)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reached: true })
    expect(videoRouteReached).toHaveBeenCalledTimes(1)
  })
})

describe('POST /api/admin/users', () => {
  it('creates a password user with the default role', async () => {
    findUserByEmail.mockResolvedValue(null)
    createUserWithPassword.mockResolvedValue({ id: 5, email: 'new@x.io', name: null, role: 'user' })

    const res = await request(app).post('/api/admin/users').send({ email: 'new@x.io', password: 'secret-password' })

    expect(res.status).toBe(201)
    expect(res.body.user).toEqual({ id: 5, email: 'new@x.io', name: null, role: 'user' })
    expect(createUserWithPassword).toHaveBeenCalledWith({
      email: 'new@x.io',
      name: null,
      role: 'user',
      passwordHash: 'hashed',
    })
  })

  it('allows creating another admin', async () => {
    findUserByEmail.mockResolvedValue(null)
    createUserWithPassword.mockResolvedValue({ id: 6, email: 'a2@x.io', name: null, role: 'admin' })

    const res = await request(app)
      .post('/api/admin/users')
      .send({ email: 'a2@x.io', password: 'secret-password', role: 'admin' })

    expect(res.status).toBe(201)
    expect(res.body.user.role).toBe('admin')
  })

  it('rejects an invalid role', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .send({ email: 'new@x.io', password: 'secret-password', role: 'superuser' })

    expect(res.status).toBe(400)
  })

  it('rejects a non-string name', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .send({ email: 'new@x.io', password: 'secret-password', name: 42 })

    expect(res.status).toBe(400)
    expect(createUserWithPassword).not.toHaveBeenCalled()
  })

  it('returns 409 when the email already exists', async () => {
    findUserByEmail.mockResolvedValue({ id: 1, email: 'new@x.io' })

    const res = await request(app).post('/api/admin/users').send({ email: 'new@x.io', password: 'secret-password' })

    expect(res.status).toBe(409)
    expect(createUserWithPassword).not.toHaveBeenCalled()
  })

  it('returns 409 when the insert loses a race (unique violation)', async () => {
    findUserByEmail.mockResolvedValue(null)
    createUserWithPassword.mockRejectedValue(Object.assign(new Error('dup'), { code: '23505' }))

    const res = await request(app).post('/api/admin/users').send({ email: 'new@x.io', password: 'secret-password' })

    expect(res.status).toBe(409)
  })
})

describe('GET /api/admin/config/auth', () => {
  it('returns the sign-in methods, the domain list and the Google client id', async () => {
    getAuthMethods.mockResolvedValue({ google: true, password: false, passkey: true })
    getAllowedDomains.mockResolvedValue(['example.com'])
    getGoogleClientId.mockResolvedValue('abc.apps.googleusercontent.com')
    getGoogleClientSecret.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/auth')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      googleEnabled: true,
      passwordEnabled: false,
      passkeyEnabled: true,
      passkeyOrigin: 'https://soporti.test',
      domains: ['example.com'],
      googleClientId: 'abc.apps.googleusercontent.com',
      googleClientSecretConfigured: false,
    })
  })

  it('reports that a client secret is saved without ever returning it', async () => {
    getAuthMethods.mockResolvedValue({ google: true, password: true })
    getAllowedDomains.mockResolvedValue([])
    getGoogleClientId.mockResolvedValue('abc.apps.googleusercontent.com')
    getGoogleClientSecret.mockResolvedValue('GOCSPX-super-secret')

    const res = await request(app).get('/api/admin/config/auth')

    expect(res.status).toBe(200)
    expect(res.body.googleClientSecretConfigured).toBe(true)
    expect(JSON.stringify(res.body)).not.toContain('GOCSPX-super-secret')
  })

  it('returns an empty client id when none is configured', async () => {
    getAuthMethods.mockResolvedValue({ google: false, password: true })
    getAllowedDomains.mockResolvedValue([])
    getGoogleClientId.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/auth')

    expect(res.status).toBe(200)
    expect(res.body.googleClientId).toBe('')
  })
})

describe('PUT /api/admin/config/auth/google-client-id', () => {
  it('saves a trimmed client id', async () => {
    const res = await request(app)
      .put('/api/admin/config/auth/google-client-id')
      .send({ googleClientId: '  abc.apps.googleusercontent.com  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ googleClientId: 'abc.apps.googleusercontent.com' })
    expect(setGoogleClientId).toHaveBeenCalledWith('abc.apps.googleusercontent.com')
  })

  it('accepts an empty string to clear it', async () => {
    const res = await request(app).put('/api/admin/config/auth/google-client-id').send({ googleClientId: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ googleClientId: '' })
    expect(setGoogleClientId).toHaveBeenCalledWith('')
  })

  it('rejects a non-string client id', async () => {
    const res = await request(app).put('/api/admin/config/auth/google-client-id').send({ googleClientId: 123 })

    expect(res.status).toBe(400)
    expect(setGoogleClientId).not.toHaveBeenCalled()
  })

  it('rejects a client id containing whitespace', async () => {
    const res = await request(app)
      .put('/api/admin/config/auth/google-client-id')
      .send({ googleClientId: 'has space.apps.googleusercontent.com' })

    expect(res.status).toBe(400)
    expect(setGoogleClientId).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/auth/google-client-secret', () => {
  it('saves a trimmed client secret and only reports that it is configured', async () => {
    const res = await request(app)
      .put('/api/admin/config/auth/google-client-secret')
      .send({ googleClientSecret: '  GOCSPX-super-secret  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ googleClientSecretConfigured: true })
    expect(setGoogleClientSecret).toHaveBeenCalledTimes(1)
    expect(setGoogleClientSecret).toHaveBeenCalledWith('GOCSPX-super-secret')
  })

  it('clears the secret with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/auth/google-client-secret').send({ googleClientSecret: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ googleClientSecretConfigured: false })
    expect(setGoogleClientSecret).toHaveBeenCalledWith('')
  })

  it('rejects a non-string secret', async () => {
    const res = await request(app).put('/api/admin/config/auth/google-client-secret').send({ googleClientSecret: 42 })

    expect(res.status).toBe(400)
    expect(setGoogleClientSecret).not.toHaveBeenCalled()
  })

  it('rejects a secret with whitespace inside', async () => {
    const res = await request(app)
      .put('/api/admin/config/auth/google-client-secret')
      .send({ googleClientSecret: 'GOCSPX-has space' })

    expect(res.status).toBe(400)
    expect(setGoogleClientSecret).not.toHaveBeenCalled()
  })

  it('rejects a secret longer than 200 characters', async () => {
    const res = await request(app)
      .put('/api/admin/config/auth/google-client-secret')
      .send({ googleClientSecret: 'x'.repeat(201) })

    expect(res.status).toBe(400)
    expect(setGoogleClientSecret).not.toHaveBeenCalled()
  })

  it('answers 500 without echoing the secret when saving fails', async () => {
    setGoogleClientSecret.mockRejectedValue(new Error('db down GOCSPX-super-secret'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await request(app)
      .put('/api/admin/config/auth/google-client-secret')
      .send({ googleClientSecret: 'GOCSPX-super-secret' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Google client secret.' })
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain('GOCSPX-super-secret')
  })
})

describe('GET /api/admin/config/google-drive', () => {
  it('reports configured status and the service-account email, never the key', async () => {
    getDriveCredentials.mockResolvedValue({ client_email: 'sa@proj.iam.gserviceaccount.com', private_key: 'SECRET' })

    const res = await request(app).get('/api/admin/config/google-drive')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      credentialsConfigured: true,
      serviceAccountEmail: 'sa@proj.iam.gserviceaccount.com',
    })
    expect(JSON.stringify(res.body)).not.toContain('SECRET')
  })

  it('reports not-configured when there is no credential', async () => {
    getDriveCredentials.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/google-drive')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ credentialsConfigured: false, serviceAccountEmail: '' })
  })
})

describe('PUT /api/admin/config/google-drive/credentials', () => {
  it('saves a credential and returns the service-account email', async () => {
    setDriveCredentials.mockResolvedValue({ client_email: 'sa@proj.iam.gserviceaccount.com', private_key: 'SECRET' })

    const res = await request(app)
      .put('/api/admin/config/google-drive/credentials')
      .send({ credentials: '{"client_email":"sa@proj.iam.gserviceaccount.com","private_key":"SECRET"}' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      credentialsConfigured: true,
      serviceAccountEmail: 'sa@proj.iam.gserviceaccount.com',
    })
  })

  it('accepts an empty string to clear the credential', async () => {
    setDriveCredentials.mockResolvedValue(null)

    const res = await request(app).put('/api/admin/config/google-drive/credentials').send({ credentials: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ credentialsConfigured: false, serviceAccountEmail: '' })
    expect(setDriveCredentials).toHaveBeenCalledWith('')
  })

  it('returns 400 (not 500) when the credential is invalid', async () => {
    setDriveCredentials.mockRejectedValue(
      Object.assign(new Error('The credential is missing "client_email" or "private_key".'), {
        code: 'INVALID_DRIVE_CREDENTIALS',
      })
    )

    const res = await request(app).put('/api/admin/config/google-drive/credentials').send({ credentials: 'garbage' })

    expect(res.status).toBe(400)
    expect(res.body.error).toContain('client_email')
  })

  it('rejects a non-string credential', async () => {
    const res = await request(app)
      .put('/api/admin/config/google-drive/credentials')
      .send({ credentials: { a: 1 } })

    expect(res.status).toBe(400)
    expect(setDriveCredentials).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/notion', () => {
  const index = { pages: 3, syncing: false, lastSyncAt: null, lastError: null }

  beforeEach(() => {
    getNotionIndexStatus.mockResolvedValue(index)
  })

  it('reports token presence without ever returning the token', async () => {
    getNotionToken.mockResolvedValue('ntn_secret')

    const res = await request(app).get('/api/admin/config/notion')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true, index, indexError: null })
    expect(JSON.stringify(res.body)).not.toContain('ntn_secret')
  })

  it('reports an unconfigured token', async () => {
    getNotionToken.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/notion')

    expect(res.body).toEqual({ tokenConfigured: false, index, indexError: null })
  })

  it('still reports the token when the index status cannot be read, with an error for the index', async () => {
    getNotionToken.mockResolvedValue('ntn_secret')
    getNotionIndexStatus.mockRejectedValue(new Error('db down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await request(app).get('/api/admin/config/notion')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true, index: null, indexError: 'Failed to read the search index.' })
  })

  it('returns 500 when the token cannot be read', async () => {
    getNotionToken.mockRejectedValue(new Error('db down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await request(app).get('/api/admin/config/notion')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to read the Notion settings.' })
  })
})

describe('PUT /api/admin/config/notion/token', () => {
  it('saves a trimmed token', async () => {
    const res = await request(app).put('/api/admin/config/notion/token').send({ token: '  ntn_new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true })
    expect(setNotionToken).toHaveBeenCalledWith('ntn_new')
    expect(resetNotionIndex).toHaveBeenCalledTimes(1)
    expect(resetNotionIndex).toHaveBeenCalledWith({ purge: false })
  })

  it('clears the token with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/notion/token').send({ token: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: false })
    expect(setNotionToken).toHaveBeenCalledWith('')
    expect(resetNotionIndex).toHaveBeenCalledTimes(1)
    expect(resetNotionIndex).toHaveBeenCalledWith({ purge: true })
  })

  it('rejects non-strings and token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/notion/token').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/notion/token').send({ token: 42 })).status).toBe(400)
    expect((await request(app).put('/api/admin/config/notion/token').send({ token: 'has spaces inside' })).status).toBe(
      400
    )
    expect(setNotionToken).not.toHaveBeenCalled()
  })

  it('returns 500 without echoing or storing the token when the index cannot be reset', async () => {
    resetNotionIndex.mockRejectedValue(new Error('db down ntn_new'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await request(app).put('/api/admin/config/notion/token').send({ token: 'ntn_new' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Notion token.' })
    expect(setNotionToken).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/figma', () => {
  it('reports token presence and the comment switch without ever returning the token', async () => {
    getFigmaToken.mockResolvedValue('figd_secret')
    getFigmaCommentsEnabled.mockResolvedValue(true)

    const res = await request(app).get('/api/admin/config/figma')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true, commentsEnabled: true })
    expect(JSON.stringify(res.body)).not.toContain('figd_secret')
  })

  it('reports an unconfigured token', async () => {
    getFigmaToken.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/figma')

    expect(res.body).toEqual({ tokenConfigured: false, commentsEnabled: false })
  })

  it('returns 500 when the settings cannot be read', async () => {
    getFigmaToken.mockRejectedValue(new Error('db down'))

    const res = await request(app).get('/api/admin/config/figma')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to read the Figma settings.')
  })
})

describe('PUT /api/admin/config/figma/token', () => {
  it('saves a trimmed token', async () => {
    const res = await request(app).put('/api/admin/config/figma/token').send({ token: '  figd_new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true })
    expect(setFigmaToken).toHaveBeenCalledWith('figd_new')
  })

  it('clears the token with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/figma/token').send({ token: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: false })
    expect(setFigmaToken).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/figma/token').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/figma/token').send({ token: 42 })).status).toBe(400)
    expect((await request(app).put('/api/admin/config/figma/token').send({ token: 'has spaces inside' })).status).toBe(
      400
    )
    expect(
      (
        await request(app)
          .put('/api/admin/config/figma/token')
          .send({ token: 'x'.repeat(301) })
      ).status
    ).toBe(400)
    expect(setFigmaToken).not.toHaveBeenCalled()
  })

  it('returns 500 when the token cannot be saved', async () => {
    setFigmaToken.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/figma/token').send({ token: 'figd_new' })

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to save the Figma token.')
  })
})

describe('PUT /api/admin/config/figma/comments', () => {
  it('enables the comment tool', async () => {
    const res = await request(app).put('/api/admin/config/figma/comments').send({ enabled: true })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ commentsEnabled: true })
    expect(setFigmaCommentsEnabled).toHaveBeenCalledWith(true)
  })

  it('disables it again', async () => {
    const res = await request(app).put('/api/admin/config/figma/comments').send({ enabled: false })

    expect(res.body).toEqual({ commentsEnabled: false })
    expect(setFigmaCommentsEnabled).toHaveBeenCalledWith(false)
  })

  it('rejects anything that is not a boolean', async () => {
    expect((await request(app).put('/api/admin/config/figma/comments').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/figma/comments').send({ enabled: 'yes' })).status).toBe(400)
    expect(setFigmaCommentsEnabled).not.toHaveBeenCalled()
  })

  it('returns 500 when the switch cannot be saved', async () => {
    setFigmaCommentsEnabled.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/figma/comments').send({ enabled: true })

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to save the Figma comment access.')
  })
})

describe('GET /api/admin/config/shortcut', () => {
  it('reports token presence without ever returning the token', async () => {
    getShortcutToken.mockResolvedValue('shortcut-secret')

    const res = await request(app).get('/api/admin/config/shortcut')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true, writesEnabled: false })
    expect(JSON.stringify(res.body)).not.toContain('shortcut-secret')
  })

  it('reports an unconfigured token', async () => {
    getShortcutToken.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/shortcut')

    expect(res.body).toEqual({ tokenConfigured: false, writesEnabled: false })
  })
})

describe('PUT /api/admin/config/shortcut/writes', () => {
  it('enables the write tools', async () => {
    const res = await request(app).put('/api/admin/config/shortcut/writes').send({ enabled: true })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ writesEnabled: true })
    expect(setShortcutWritesEnabled).toHaveBeenCalledWith(true)
  })

  it('disables them again', async () => {
    const res = await request(app).put('/api/admin/config/shortcut/writes').send({ enabled: false })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ writesEnabled: false })
    expect(setShortcutWritesEnabled).toHaveBeenCalledWith(false)
  })

  it('rejects anything that is not a boolean', async () => {
    const res = await request(app).put('/api/admin/config/shortcut/writes').send({ enabled: 'yes' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: '"enabled" must be a boolean.' })
    expect(setShortcutWritesEnabled).not.toHaveBeenCalled()
  })

  it('reports a failure to save', async () => {
    setShortcutWritesEnabled.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/shortcut/writes').send({ enabled: true })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Shortcut write access.' })
  })
})

describe('PUT /api/admin/config/shortcut/token', () => {
  it('saves a trimmed token', async () => {
    const res = await request(app).put('/api/admin/config/shortcut/token').send({ token: '  sc-token-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true })
    expect(setShortcutToken).toHaveBeenCalledWith('sc-token-new')
  })

  it('clears the token with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/shortcut/token').send({ token: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: false })
    expect(setShortcutToken).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/shortcut/token').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/shortcut/token').send({ token: 42 })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/shortcut/token').send({ token: 'has spaces inside' })).status
    ).toBe(400)
    expect(setShortcutToken).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/helpjuice', () => {
  it('reports API key presence without ever returning it, and returns the account', async () => {
    getHelpjuiceApiKey.mockResolvedValue('hj_secret')
    getHelpjuiceAccount.mockResolvedValue('acme')

    const res = await request(app).get('/api/admin/config/helpjuice')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: true, account: 'acme' })
    expect(JSON.stringify(res.body)).not.toContain('hj_secret')
  })

  it('reports an unconfigured integration', async () => {
    getHelpjuiceApiKey.mockResolvedValue(null)
    getHelpjuiceAccount.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/helpjuice')

    expect(res.body).toEqual({ apiKeyConfigured: false, account: '' })
  })
})

describe('PUT /api/admin/config/helpjuice/api-key', () => {
  it('saves a trimmed API key', async () => {
    const res = await request(app).put('/api/admin/config/helpjuice/api-key').send({ apiKey: '  hj_new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: true })
    expect(setHelpjuiceApiKey).toHaveBeenCalledWith('hj_new')
  })

  it('clears the API key with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/helpjuice/api-key').send({ apiKey: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: false })
    expect(setHelpjuiceApiKey).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and key-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/helpjuice/api-key').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/helpjuice/api-key').send({ apiKey: 42 })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/helpjuice/api-key').send({ apiKey: 'has spaces inside' })).status
    ).toBe(400)
    expect(setHelpjuiceApiKey).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/helpjuice/account', () => {
  it('saves a trimmed, lowercased account subdomain', async () => {
    const res = await request(app).put('/api/admin/config/helpjuice/account').send({ account: '  Acme  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ account: 'acme' })
    expect(setHelpjuiceAccount).toHaveBeenCalledWith('acme')
  })

  it('clears the account with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/helpjuice/account').send({ account: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ account: '' })
    expect(setHelpjuiceAccount).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and invalid subdomains', async () => {
    expect((await request(app).put('/api/admin/config/helpjuice/account').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/helpjuice/account').send({ account: 42 })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/helpjuice/account').send({ account: 'not a subdomain' })).status
    ).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/helpjuice/account').send({ account: 'acme.helpjuice.com' })).status
    ).toBe(400)
    expect(setHelpjuiceAccount).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/sentry', () => {
  it('reports auth token presence without ever returning it, and returns the org', async () => {
    getSentryToken.mockResolvedValue('sntrys_secret')
    getSentryOrg.mockResolvedValue('my-org')

    const res = await request(app).get('/api/admin/config/sentry')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true, org: 'my-org', issueLimit: 10 })
    expect(JSON.stringify(res.body)).not.toContain('sntrys_secret')
  })

  it('reports an unconfigured integration', async () => {
    getSentryToken.mockResolvedValue(null)
    getSentryOrg.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/sentry')

    expect(res.body).toEqual({ tokenConfigured: false, org: '', issueLimit: 10 })
  })
})

describe('PUT /api/admin/config/sentry/auth-token', () => {
  it('saves a trimmed auth token', async () => {
    const res = await request(app).put('/api/admin/config/sentry/auth-token').send({ token: '  sntrys_new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true })
    expect(setSentryToken).toHaveBeenCalledWith('sntrys_new')
  })

  it('clears the auth token with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/sentry/auth-token').send({ token: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: false })
    expect(setSentryToken).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/sentry/auth-token').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/sentry/auth-token').send({ token: 42 })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/sentry/auth-token').send({ token: 'has spaces inside' })).status
    ).toBe(400)
    expect(setSentryToken).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/sentry/org', () => {
  it('saves a trimmed, lowercased org slug', async () => {
    const res = await request(app).put('/api/admin/config/sentry/org').send({ org: '  My-Org  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ org: 'my-org' })
    expect(setSentryOrg).toHaveBeenCalledWith('my-org')
  })

  it('clears the org with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/sentry/org').send({ org: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ org: '' })
    expect(setSentryOrg).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and invalid slugs', async () => {
    expect((await request(app).put('/api/admin/config/sentry/org').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/sentry/org').send({ org: 42 })).status).toBe(400)
    expect((await request(app).put('/api/admin/config/sentry/org').send({ org: 'not a slug' })).status).toBe(400)
    expect(setSentryOrg).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/sentry/issue-limit', () => {
  it('saves the limit and returns the effective value', async () => {
    getSentryIssueLimit.mockResolvedValue(25)

    const res = await request(app).put('/api/admin/config/sentry/issue-limit').send({ issueLimit: 25 })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ issueLimit: 25 })
    expect(setSentryIssueLimit).toHaveBeenCalledTimes(1)
    expect(setSentryIssueLimit).toHaveBeenCalledWith(25)
  })

  it('clears the limit with an empty value so the default applies', async () => {
    const res = await request(app).put('/api/admin/config/sentry/issue-limit').send({ issueLimit: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ issueLimit: 10 })
    expect(setSentryIssueLimit).toHaveBeenCalledWith(null)
  })

  it('rejects values that are not integers between 1 and 100', async () => {
    for (const issueLimit of [0, 101, 2.5, 'abc', undefined, true, [25]]) {
      const res = await request(app).put('/api/admin/config/sentry/issue-limit').send({ issueLimit })
      expect(res.status).toBe(400)
    }
    expect(setSentryIssueLimit).not.toHaveBeenCalled()
  })

  it('returns 500 when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setSentryIssueLimit.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/sentry/issue-limit').send({ issueLimit: 25 })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Sentry issue limit.' })
  })
})

describe('GET /api/admin/config/langfuse', () => {
  it('reports key presence without returning the keys, plus the host, content mode and last export error', async () => {
    getLangfuseConfig.mockResolvedValue({
      publicKey: 'pk-lf-public',
      secretKey: 'sk-lf-secret',
      host: 'https://cloud.langfuse.com',
      metadataOnly: true,
    })
    getLastExportError.mockReturnValue({ status: 401, at: '2026-10-26T10:00:00.000Z' })

    const res = await request(app).get('/api/admin/config/langfuse')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      publicKeyConfigured: true,
      secretKeyConfigured: true,
      host: 'https://cloud.langfuse.com',
      metadataOnly: true,
      lastExportError: { status: 401, at: '2026-10-26T10:00:00.000Z' },
    })
    expect(JSON.stringify(res.body)).not.toContain('pk-lf-public')
    expect(JSON.stringify(res.body)).not.toContain('sk-lf-secret')
  })

  it('reports an unconfigured integration', async () => {
    getLangfuseConfig.mockResolvedValue({ publicKey: null, secretKey: null, host: null, metadataOnly: false })

    const res = await request(app).get('/api/admin/config/langfuse')

    expect(res.body).toEqual({
      publicKeyConfigured: false,
      secretKeyConfigured: false,
      host: '',
      metadataOnly: false,
      lastExportError: null,
    })
  })

  it('returns a generic 500 when the settings cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    getLangfuseConfig.mockRejectedValue(new Error('db down'))

    const res = await request(app).get('/api/admin/config/langfuse')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to read the Langfuse settings.' })
  })
})

describe('PUT /api/admin/config/langfuse keys', () => {
  it.each([
    { path: 'public-key', field: 'publicKey', flag: 'publicKeyConfigured', setter: setLangfusePublicKey },
    { path: 'secret-key', field: 'secretKey', flag: 'secretKeyConfigured', setter: setLangfuseSecretKey },
  ])('saves a trimmed $field and clears it with an empty string', async ({ path, field, flag, setter }) => {
    const saved = await request(app)
      .put(`/api/admin/config/langfuse/${path}`)
      .send({ [field]: '  lf-key-1  ' })
    expect(saved.status).toBe(200)
    expect(saved.body).toEqual({ [flag]: true })
    expect(setter).toHaveBeenCalledTimes(1)
    expect(setter).toHaveBeenCalledWith('lf-key-1')
    expect(resetExportFailure).toHaveBeenCalledTimes(1)

    const cleared = await request(app)
      .put(`/api/admin/config/langfuse/${path}`)
      .send({ [field]: '' })
    expect(cleared.body).toEqual({ [flag]: false })
    expect(setter).toHaveBeenLastCalledWith('')
  })

  it.each([
    { path: 'public-key', body: {}, setter: setLangfusePublicKey },
    { path: 'public-key', body: { publicKey: 42 }, setter: setLangfusePublicKey },
    { path: 'secret-key', body: { secretKey: 'has spaces inside' }, setter: setLangfuseSecretKey },
    { path: 'secret-key', body: { secretKey: 'x'.repeat(301) }, setter: setLangfuseSecretKey },
  ])('rejects $body on $path', async ({ path, body, setter }) => {
    const res = await request(app).put(`/api/admin/config/langfuse/${path}`).send(body)

    expect(res.status).toBe(400)
    expect(setter).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when a key cannot be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setLangfuseSecretKey.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/langfuse/secret-key').send({ secretKey: 'sk-lf-1' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Langfuse secret key.' })
  })
})

describe('PUT /api/admin/config/langfuse/host', () => {
  it.each([
    { input: ' https://cloud.langfuse.com/ ', stored: 'https://cloud.langfuse.com' },
    { input: 'https://us.cloud.langfuse.com', stored: 'https://us.cloud.langfuse.com' },
    { input: 'http://langfuse.internal:3000/observability//', stored: 'http://langfuse.internal:3000/observability' },
    { input: 'https://[::1]:3000', stored: 'https://[::1]:3000' },
    { input: '', stored: '' },
  ])('stores "$input" as "$stored"', async ({ input, stored }) => {
    const res = await request(app).put('/api/admin/config/langfuse/host').send({ host: input })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ host: stored })
    expect(setLangfuseHost).toHaveBeenCalledTimes(1)
    expect(setLangfuseHost).toHaveBeenCalledWith(stored)
    expect(resetExportFailure).toHaveBeenCalledTimes(1)
  })

  it.each([
    { body: {} },
    { body: { host: 42 } },
    { body: { host: 'cloud.langfuse.com' } },
    { body: { host: 'ftp://cloud.langfuse.com' } },
    { body: { host: 'https://user:pass@cloud.langfuse.com' } },
    { body: { host: 'https://cloud.langfuse.com/?x=1' } },
    { body: { host: 'https://cloud.langfuse.com/#frag' } },
    { body: { host: `https://${'a'.repeat(300)}.com` } },
  ])('rejects $body.host', async ({ body }) => {
    const res = await request(app).put('/api/admin/config/langfuse/host').send(body)

    expect(res.status).toBe(400)
    expect(setLangfuseHost).not.toHaveBeenCalled()
    expect(resetExportFailure).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the host cannot be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setLangfuseHost.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/langfuse/host').send({ host: 'https://cloud.langfuse.com' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Langfuse host.' })
  })
})

describe('PUT /api/admin/config/langfuse/metadata-only', () => {
  it.each([true, false])('stores %s', async enabled => {
    const res = await request(app).put('/api/admin/config/langfuse/metadata-only').send({ enabled })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ metadataOnly: enabled })
    expect(setLangfuseMetadataOnly).toHaveBeenCalledTimes(1)
    expect(setLangfuseMetadataOnly).toHaveBeenCalledWith(enabled)
  })

  it('rejects a non-boolean', async () => {
    const res = await request(app).put('/api/admin/config/langfuse/metadata-only').send({ enabled: 'yes' })

    expect(res.status).toBe(400)
    expect(setLangfuseMetadataOnly).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the setting cannot be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setLangfuseMetadataOnly.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/langfuse/metadata-only').send({ enabled: true })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Langfuse content setting.' })
  })
})

describe('GET /api/admin/config/betterstack', () => {
  it('reports secret presence without ever returning the secrets, and returns the host and username', async () => {
    getBetterstackApiToken.mockResolvedValue('bs_token_secret')
    getBetterstackConnectHost.mockResolvedValue('eu-nbg-2-connect.betterstackdata.com')
    getBetterstackUsername.mockResolvedValue('u1234')
    getBetterstackPassword.mockResolvedValue('p4ssw0rd_secret')

    const res = await request(app).get('/api/admin/config/betterstack')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      tokenConfigured: true,
      host: 'eu-nbg-2-connect.betterstackdata.com',
      username: 'u1234',
      passwordConfigured: true,
    })
    expect(JSON.stringify(res.body)).not.toContain('bs_token_secret')
    expect(JSON.stringify(res.body)).not.toContain('p4ssw0rd_secret')
  })

  it('reports an unconfigured integration', async () => {
    getBetterstackApiToken.mockResolvedValue(null)
    getBetterstackConnectHost.mockResolvedValue(null)
    getBetterstackUsername.mockResolvedValue(null)
    getBetterstackPassword.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/betterstack')

    expect(res.body).toEqual({ tokenConfigured: false, host: '', username: '', passwordConfigured: false })
  })
})

describe('PUT /api/admin/config/betterstack/api-token', () => {
  it('saves a trimmed token and clears it with an empty string', async () => {
    const saved = await request(app).put('/api/admin/config/betterstack/api-token').send({ token: '  bs_new  ' })
    expect(saved.status).toBe(200)
    expect(saved.body).toEqual({ tokenConfigured: true })
    expect(setBetterstackApiToken).toHaveBeenCalledWith('bs_new')

    const cleared = await request(app).put('/api/admin/config/betterstack/api-token').send({ token: '' })
    expect(cleared.body).toEqual({ tokenConfigured: false })
    expect(setBetterstackApiToken).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/betterstack/api-token').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/betterstack/api-token').send({ token: 42 })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/betterstack/api-token').send({ token: 'has spaces inside' })).status
    ).toBe(400)
    expect(setBetterstackApiToken).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/betterstack/connect-host', () => {
  it('normalizes a pasted host by dropping the scheme and trailing slash', async () => {
    const res = await request(app)
      .put('/api/admin/config/betterstack/connect-host')
      .send({ host: ' https://EU-NBG-2-connect.betterstackdata.com/ ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ host: 'eu-nbg-2-connect.betterstackdata.com' })
    expect(setBetterstackConnectHost).toHaveBeenCalledWith('eu-nbg-2-connect.betterstackdata.com')
  })

  it('keeps an explicit port', async () => {
    const res = await request(app)
      .put('/api/admin/config/betterstack/connect-host')
      .send({ host: 'eu-fsn-3-connect.betterstackdata.com:443' })

    expect(res.body).toEqual({ host: 'eu-fsn-3-connect.betterstackdata.com:443' })
  })

  it('clears the host with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/betterstack/connect-host').send({ host: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ host: '' })
    expect(setBetterstackConnectHost).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and anything that is not a hostname', async () => {
    expect((await request(app).put('/api/admin/config/betterstack/connect-host').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/betterstack/connect-host').send({ host: 42 })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/betterstack/connect-host').send({ host: 'not a host' })).status
    ).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/betterstack/connect-host').send({ host: 'localhost' })).status
    ).toBe(400)
    expect(setBetterstackConnectHost).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/betterstack/connection-username', () => {
  it('saves a trimmed username and returns it', async () => {
    const res = await request(app)
      .put('/api/admin/config/betterstack/connection-username')
      .send({ username: '  u1234  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ username: 'u1234' })
    expect(setBetterstackUsername).toHaveBeenCalledWith('u1234')
  })

  it('rejects non-strings and usernames with whitespace', async () => {
    expect((await request(app).put('/api/admin/config/betterstack/connection-username').send({})).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/betterstack/connection-username').send({ username: 'u 1234' })).status
    ).toBe(400)
    expect(setBetterstackUsername).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/betterstack/connection-password', () => {
  it('saves the password without returning it and clears it with an empty string', async () => {
    const saved = await request(app)
      .put('/api/admin/config/betterstack/connection-password')
      .send({ password: '  p4ssw0rd  ' })
    expect(saved.status).toBe(200)
    expect(saved.body).toEqual({ passwordConfigured: true })
    expect(JSON.stringify(saved.body)).not.toContain('p4ssw0rd')
    expect(setBetterstackPassword).toHaveBeenCalledWith('p4ssw0rd')

    const cleared = await request(app).put('/api/admin/config/betterstack/connection-password').send({ password: '' })
    expect(cleared.body).toEqual({ passwordConfigured: false })
    expect(setBetterstackPassword).toHaveBeenCalledWith('')
  })

  it('rejects non-strings', async () => {
    expect((await request(app).put('/api/admin/config/betterstack/connection-password').send({})).status).toBe(400)
    expect(setBetterstackPassword).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/shopify', () => {
  it('returns the token service URL and only whether the Authorization header is set', async () => {
    getShopifyTokenUrl.mockResolvedValue('https://tokens.example.com/shopify/{{store}}')
    getShopifyTokenAuthorization.mockResolvedValue('internal-secret')

    const res = await request(app).get('/api/admin/config/shopify')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      tokenUrl: 'https://tokens.example.com/shopify/{{store}}',
      authorizationConfigured: true,
    })
    expect(JSON.stringify(res.body)).not.toContain('internal-secret')
  })

  it('reports an unconfigured integration', async () => {
    getShopifyTokenUrl.mockResolvedValue(null)
    getShopifyTokenAuthorization.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/shopify')

    expect(res.body).toEqual({ tokenUrl: '', authorizationConfigured: false })
  })

  it('returns 500 when the settings cannot be read', async () => {
    getShopifyTokenUrl.mockRejectedValue(new Error('db down'))

    const res = await request(app).get('/api/admin/config/shopify')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to read the Shopify settings.' })
  })
})

describe('PUT /api/admin/config/shopify/token-url', () => {
  it('saves a trimmed http(s) URL with the store placeholder', async () => {
    const res = await request(app)
      .put('/api/admin/config/shopify/token-url')
      .send({ tokenUrl: '  https://tokens.example.com/shopify/{{store}}  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenUrl: 'https://tokens.example.com/shopify/{{store}}' })
    expect(setShopifyTokenUrl).toHaveBeenCalledTimes(1)
    expect(setShopifyTokenUrl).toHaveBeenCalledWith('https://tokens.example.com/shopify/{{store}}')
  })

  it('clears the URL with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/shopify/token-url').send({ tokenUrl: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenUrl: '' })
    expect(setShopifyTokenUrl).toHaveBeenCalledWith('')
  })

  it('rejects non-strings, non-http URLs, URLs without the placeholder and overly long URLs', async () => {
    const invalid = [
      {},
      { tokenUrl: 42 },
      { tokenUrl: 'not a url {{store}}' },
      { tokenUrl: 'ftp://tokens.example.com/{{store}}' },
      { tokenUrl: 'https://tokens.example.com/stores/token' },
      { tokenUrl: `https://tokens.example.com/{{store}}/${'x'.repeat(2000)}` },
    ]

    for (const body of invalid) {
      const res = await request(app).put('/api/admin/config/shopify/token-url').send(body)
      expect(res.status).toBe(400)
    }
    expect(setShopifyTokenUrl).not.toHaveBeenCalled()
  })

  it('returns 500 when the URL cannot be saved', async () => {
    setShopifyTokenUrl.mockRejectedValue(new Error('db down'))

    const res = await request(app)
      .put('/api/admin/config/shopify/token-url')
      .send({ tokenUrl: 'https://tokens.example.com/shopify/{{store}}' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Shopify token service URL.' })
  })
})

describe('PUT /api/admin/config/shopify/token-authorization', () => {
  it('saves a header value with spaces and never echoes it back', async () => {
    const res = await request(app)
      .put('/api/admin/config/shopify/token-authorization')
      .send({ authorization: '  Bearer internal-secret  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ authorizationConfigured: true })
    expect(setShopifyTokenAuthorization).toHaveBeenCalledTimes(1)
    expect(setShopifyTokenAuthorization).toHaveBeenCalledWith('Bearer internal-secret')
  })

  it('clears the header value with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/shopify/token-authorization').send({ authorization: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ authorizationConfigured: false })
    expect(setShopifyTokenAuthorization).toHaveBeenCalledWith('')
  })

  it('rejects non-strings, line breaks and overly long values', async () => {
    const invalid = [
      {},
      { authorization: 42 },
      { authorization: 'secret\r\nX-Other: 1' },
      { authorization: 'x'.repeat(2001) },
    ]

    for (const body of invalid) {
      const res = await request(app).put('/api/admin/config/shopify/token-authorization').send(body)
      expect(res.status).toBe(400)
    }
    expect(setShopifyTokenAuthorization).not.toHaveBeenCalled()
  })

  it('returns 500 when the header value cannot be saved', async () => {
    setShopifyTokenAuthorization.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/shopify/token-authorization').send({ authorization: 'x' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Shopify token service Authorization header.' })
  })
})

describe('GET /api/admin/config/slack', () => {
  it('reports each credential presence without ever returning the values', async () => {
    getSlackBotToken.mockResolvedValue('xoxb-secret')
    getSlackAppToken.mockResolvedValue('xapp-secret')
    getSlackSigningSecret.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/slack')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      botTokenConfigured: true,
      appTokenConfigured: true,
      signingSecretConfigured: false,
    })
    expect(JSON.stringify(res.body)).not.toContain('secret')
  })

  it('reports unconfigured credentials', async () => {
    getSlackBotToken.mockResolvedValue(null)
    getSlackAppToken.mockResolvedValue(null)
    getSlackSigningSecret.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/slack')

    expect(res.body).toEqual({
      botTokenConfigured: false,
      appTokenConfigured: false,
      signingSecretConfigured: false,
    })
  })
})

describe('PUT /api/admin/config/slack/bot-token', () => {
  it('saves a trimmed token and reconnects the bot', async () => {
    const res = await request(app).put('/api/admin/config/slack/bot-token').send({ token: '  xoxb-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ botTokenConfigured: true })
    expect(setSlackBotToken).toHaveBeenCalledWith('xoxb-new')
    expect(restartSlackBot).toHaveBeenCalled()
  })

  it('clears the token with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/slack/bot-token').send({ token: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ botTokenConfigured: false })
    expect(setSlackBotToken).toHaveBeenCalledWith('')
    expect(restartSlackBot).toHaveBeenCalled()
  })

  it('rejects non-strings and token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/slack/bot-token').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/slack/bot-token').send({ token: 42 })).status).toBe(400)
    expect((await request(app).put('/api/admin/config/slack/bot-token').send({ token: 'has spaces' })).status).toBe(400)
    expect(setSlackBotToken).not.toHaveBeenCalled()
    expect(restartSlackBot).not.toHaveBeenCalled()
  })

  it('still succeeds when the reconnect fails (value already persisted)', async () => {
    restartSlackBot.mockRejectedValue(new Error('socket boom'))

    const res = await request(app).put('/api/admin/config/slack/bot-token').send({ token: 'xoxb-new' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ botTokenConfigured: true })
    expect(setSlackBotToken).toHaveBeenCalledWith('xoxb-new')
  })
})

describe('PUT /api/admin/config/slack/app-token', () => {
  it('saves a trimmed token and reconnects the bot', async () => {
    const res = await request(app).put('/api/admin/config/slack/app-token').send({ token: '  xapp-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ appTokenConfigured: true })
    expect(setSlackAppToken).toHaveBeenCalledWith('xapp-new')
    expect(restartSlackBot).toHaveBeenCalled()
  })

  it('rejects token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/slack/app-token').send({ token: 42 })).status).toBe(400)
    expect(setSlackAppToken).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/slack/signing-secret', () => {
  it('saves a trimmed secret and reconnects the bot', async () => {
    const res = await request(app).put('/api/admin/config/slack/signing-secret').send({ secret: '  sign-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ signingSecretConfigured: true })
    expect(setSlackSigningSecret).toHaveBeenCalledWith('sign-new')
    expect(restartSlackBot).toHaveBeenCalled()
  })

  it('clears the secret with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/slack/signing-secret').send({ secret: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ signingSecretConfigured: false })
    expect(setSlackSigningSecret).toHaveBeenCalledWith('')
  })

  it('rejects non-strings', async () => {
    expect((await request(app).put('/api/admin/config/slack/signing-secret').send({ secret: 42 })).status).toBe(400)
    expect(setSlackSigningSecret).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/auth/methods', () => {
  describe('without a trusted public origin', () => {
    beforeEach(async () => {
      const { default: config } = await import('../config.js')
      const previous = config.security.passkeyOrigin
      config.security.passkeyOrigin = null

      return () => {
        config.security.passkeyOrigin = previous
      }
    })

    it('rejects passkey activation', async () => {
      getAuthMethods.mockResolvedValue({ google: false, password: true, passkey: false })
      const res = await request(app)
        .put('/api/admin/config/auth/methods')
        .send({ googleEnabled: false, passwordEnabled: true, passkeyEnabled: true })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/PUBLIC_URL/)
      expect(setAuthMethods).not.toHaveBeenCalled()
    })

    it('lets clients save other methods while keeping passkeys enabled', async () => {
      getAuthMethods.mockResolvedValue({ google: false, password: true, passkey: true })
      setAuthMethods.mockResolvedValue({ google: true, password: true, passkey: true })
      const toggles = { googleEnabled: true, passwordEnabled: true, passkeyEnabled: true }

      const res = await request(app).put('/api/admin/config/auth/methods').send(toggles)

      expect(res.status).toBe(200)
      expect(res.body).toEqual(toggles)
      expect(setAuthMethods).toHaveBeenCalledTimes(1)
      expect(setAuthMethods).toHaveBeenCalledWith({ google: true, password: true, passkey: true })
    })

    it('allows passkeys to be turned off', async () => {
      const toggles = { googleEnabled: false, passwordEnabled: true, passkeyEnabled: false }
      setAuthMethods.mockResolvedValue({ google: false, password: true, passkey: false })

      const res = await request(app).put('/api/admin/config/auth/methods').send(toggles)

      expect(res.status).toBe(200)
      expect(res.body).toEqual(toggles)
      expect(getAuthMethods).not.toHaveBeenCalled()
    })
  })

  it('saves passkey policy independently of the other sign-in methods', async () => {
    const toggles = { googleEnabled: false, passwordEnabled: false, passkeyEnabled: true }
    setAuthMethods.mockResolvedValue({ google: false, password: false, passkey: true })

    const res = await request(app).put('/api/admin/config/auth/methods').send(toggles)

    expect(res.status).toBe(200)
    expect(res.body).toEqual(toggles)
    expect(setAuthMethods).toHaveBeenCalledTimes(1)
    expect(setAuthMethods).toHaveBeenCalledWith({ google: false, password: false, passkey: true })
  })

  it('accepts a request from an older client without the passkey toggle', async () => {
    setAuthMethods.mockResolvedValue({ google: true, password: false })

    const res = await request(app)
      .put('/api/admin/config/auth/methods')
      .send({ googleEnabled: true, passwordEnabled: false })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ googleEnabled: true, passwordEnabled: false })
    expect(setAuthMethods).toHaveBeenCalledWith({ google: true, password: false })
  })

  it('rejects non-boolean toggles', async () => {
    const res = await request(app)
      .put('/api/admin/config/auth/methods')
      .send({ googleEnabled: true, passwordEnabled: false, passkeyEnabled: 'on' })
    expect(res.status).toBe(400)
    expect((await request(app).put('/api/admin/config/auth/methods').send({ googleEnabled: true })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/auth/methods').send({ googleEnabled: 'yes', passwordEnabled: true }))
        .status
    ).toBe(400)
    expect(setAuthMethods).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/allowed-domains', () => {
  it('returns the domains', async () => {
    getAllowedDomains.mockResolvedValue(['example.com'])

    const res = await request(app).get('/api/admin/config/allowed-domains')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ domains: ['example.com'] })
  })
})

describe('PUT /api/admin/config/allowed-domains', () => {
  it('normalizes, dedupes and saves the list', async () => {
    setAllowedDomains.mockResolvedValue(['example.com', 'example.org'])

    const res = await request(app)
      .put('/api/admin/config/allowed-domains')
      .send({ domains: [' Example.COM ', 'example.org', 'example.com', ''] })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ domains: ['example.com', 'example.org'] })
    expect(setAllowedDomains).toHaveBeenCalledWith(['example.com', 'example.org'])
  })

  it('accepts an empty list (disables Google sign-in)', async () => {
    setAllowedDomains.mockResolvedValue([])

    const res = await request(app).put('/api/admin/config/allowed-domains').send({ domains: [] })

    expect(res.status).toBe(200)
    expect(setAllowedDomains).toHaveBeenCalledWith([])
  })

  it('rejects non-arrays and invalid domains', async () => {
    expect((await request(app).put('/api/admin/config/allowed-domains').send({ domains: 'example.com' })).status).toBe(
      400
    )
    expect(
      (
        await request(app)
          .put('/api/admin/config/allowed-domains')
          .send({ domains: [42] })
      ).status
    ).toBe(400)

    const res = await request(app)
      .put('/api/admin/config/allowed-domains')
      .send({ domains: ['not a domain'] })
    expect(res.status).toBe(400)
    expect(res.body.error).toContain('not a domain')
    expect(setAllowedDomains).not.toHaveBeenCalled()
  })

  it('rejects more than 100 domains', async () => {
    const domains = Array.from({ length: 101 }, (_, i) => `d${i}.io`)

    const res = await request(app).put('/api/admin/config/allowed-domains').send({ domains })

    expect(res.status).toBe(400)
    expect(setAllowedDomains).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/github', () => {
  it('reports secret presence without ever returning the secrets', async () => {
    getGithubToken.mockResolvedValue('ghp_secret')
    getWebhookSecret.mockResolvedValue('hook-secret')
    getRepoCatalog.mockResolvedValue('### org/api\nBackend.')
    getGithubWritesEnabled.mockResolvedValue(true)

    const res = await request(app).get('/api/admin/config/github')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      tokenConfigured: true,
      webhookSecretConfigured: true,
      repoCatalog: '### org/api\nBackend.',
      writesEnabled: true,
    })
    expect(JSON.stringify(res.body)).not.toContain('ghp_secret')
    expect(JSON.stringify(res.body)).not.toContain('hook-secret')
  })

  it('reports unconfigured secrets', async () => {
    getGithubToken.mockResolvedValue(null)
    getWebhookSecret.mockResolvedValue(null)
    getRepoCatalog.mockResolvedValue('')
    getGithubWritesEnabled.mockResolvedValue(false)

    const res = await request(app).get('/api/admin/config/github')

    expect(res.body).toEqual({
      tokenConfigured: false,
      webhookSecretConfigured: false,
      repoCatalog: '',
      writesEnabled: false,
    })
  })

  it('does not leak the error when the settings cannot be read', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getGithubToken.mockResolvedValue('ghp_secret')
    getWebhookSecret.mockResolvedValue(null)
    getRepoCatalog.mockResolvedValue('')
    getGithubWritesEnabled.mockRejectedValue(new Error('db down'))

    const res = await request(app).get('/api/admin/config/github')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to read the GitHub settings.' })
    spy.mockRestore()
  })
})

describe('PUT /api/admin/config/github/writes', () => {
  it('turns the write switch on and off', async () => {
    setGithubWritesEnabled.mockResolvedValue(undefined)

    const on = await request(app).put('/api/admin/config/github/writes').send({ enabled: true })
    const off = await request(app).put('/api/admin/config/github/writes').send({ enabled: false })

    expect(on.status).toBe(200)
    expect(on.body).toEqual({ writesEnabled: true })
    expect(off.status).toBe(200)
    expect(off.body).toEqual({ writesEnabled: false })
    expect(setGithubWritesEnabled).toHaveBeenCalledTimes(2)
    expect(setGithubWritesEnabled).toHaveBeenNthCalledWith(1, true)
    expect(setGithubWritesEnabled).toHaveBeenNthCalledWith(2, false)
  })

  it('rejects anything but a boolean without saving', async () => {
    for (const body of [{ enabled: 'yes' }, { enabled: 1 }, {}]) {
      const res = await request(app).put('/api/admin/config/github/writes').send(body)

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: '"enabled" must be a boolean.' })
    }
    expect(setGithubWritesEnabled).not.toHaveBeenCalled()
  })

  it('does not leak the error when the save fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    setGithubWritesEnabled.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/config/github/writes').send({ enabled: true })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the GitHub write access.' })
    expect(spy).toHaveBeenCalledWith('Admin set github writes error:', expect.any(Error))
    spy.mockRestore()
  })
})

describe('PUT /api/admin/config/github/webhook-secret', () => {
  it('saves a trimmed secret', async () => {
    const res = await request(app).put('/api/admin/config/github/webhook-secret').send({ secret: '  hook-123  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ webhookSecretConfigured: true })
    expect(setWebhookSecret).toHaveBeenCalledWith('hook-123')
  })

  it('clears the secret with an empty string (disables PR reviews)', async () => {
    const res = await request(app).put('/api/admin/config/github/webhook-secret').send({ secret: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ webhookSecretConfigured: false })
    expect(setWebhookSecret).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and oversized secrets', async () => {
    expect((await request(app).put('/api/admin/config/github/webhook-secret').send({})).status).toBe(400)
    expect(
      (
        await request(app)
          .put('/api/admin/config/github/webhook-secret')
          .send({ secret: 'x'.repeat(201) })
      ).status
    ).toBe(400)
    expect(setWebhookSecret).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/github/token', () => {
  it('saves a trimmed token', async () => {
    const res = await request(app).put('/api/admin/config/github/token').send({ token: '  ghp_new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: true })
    expect(setGithubToken).toHaveBeenCalledWith('ghp_new')
  })

  it('clears the token with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/github/token').send({ token: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ tokenConfigured: false })
    expect(setGithubToken).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and token-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/github/token').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/github/token').send({ token: 42 })).status).toBe(400)
    expect((await request(app).put('/api/admin/config/github/token').send({ token: 'has spaces inside' })).status).toBe(
      400
    )
    expect(
      (
        await request(app)
          .put('/api/admin/config/github/token')
          .send({ token: 'x'.repeat(201) })
      ).status
    ).toBe(400)
    expect(setGithubToken).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/github/catalog', () => {
  it('saves the catalog text', async () => {
    const res = await request(app).put('/api/admin/config/github/catalog').send({ catalog: '### org/api\nBackend.' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ repoCatalog: '### org/api\nBackend.' })
    expect(setRepoCatalog).toHaveBeenCalledWith('### org/api\nBackend.')
  })

  it('accepts an empty catalog (clears the prompt section)', async () => {
    const res = await request(app).put('/api/admin/config/github/catalog').send({ catalog: '' })

    expect(res.status).toBe(200)
    expect(setRepoCatalog).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and oversized catalogs', async () => {
    expect((await request(app).put('/api/admin/config/github/catalog').send({})).status).toBe(400)
    expect(
      (
        await request(app)
          .put('/api/admin/config/github/catalog')
          .send({ catalog: 'x'.repeat(100_001) })
      ).status
    ).toBe(400)
    expect(setRepoCatalog).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/llm', () => {
  it('reports every provider and its model, never an API key', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    getOpenAIApiKey.mockResolvedValue('sk-secret')
    getOpenAIModel.mockResolvedValue('gpt-5.2-codex')
    getAnthropicApiKey.mockResolvedValue('sk-ant-secret')
    getAnthropicModel.mockResolvedValue('claude-opus-5')
    getOpenRouterApiKey.mockResolvedValue('sk-or-secret')
    getOpenRouterModel.mockResolvedValue('deepseek/deepseek-chat')
    getReasoningEffort.mockResolvedValue('low')

    const res = await request(app).get('/api/admin/config/llm')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      provider: 'anthropic',
      providers: [
        { id: 'openai', label: 'OpenAI' },
        { id: 'anthropic', label: 'Anthropic' },
        { id: 'openrouter', label: 'OpenRouter' },
      ],
      openaiApiKeyConfigured: true,
      openaiModel: 'gpt-5.2-codex',
      anthropicApiKeyConfigured: true,
      anthropicModel: 'claude-opus-5',
      openrouterApiKeyConfigured: true,
      openrouterModel: 'deepseek/deepseek-chat',
      reasoningEffort: 'low',
      reasoningEffortLevels: ['low', 'medium', 'high'],
      channels: [
        { id: 'chat', provider: '', model: '', configured: true },
        { id: 'bots', provider: '', model: '', configured: true },
        { id: 'mcp', provider: '', model: '', configured: true },
        { id: 'review', provider: '', model: '', configured: true },
      ],
    })
    expect(JSON.stringify(res.body)).not.toContain('secret')
  })

  it('reports unconfigured credentials as empty and falls back to the default provider', async () => {
    getLlmProvider.mockResolvedValue(null)
    getOpenAIApiKey.mockResolvedValue(null)
    getOpenAIModel.mockResolvedValue(null)
    getAnthropicApiKey.mockResolvedValue(null)
    getAnthropicModel.mockResolvedValue(null)
    getOpenRouterApiKey.mockResolvedValue(null)
    getOpenRouterModel.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/llm')

    expect(res.body).toMatchObject({
      provider: 'openai',
      openaiApiKeyConfigured: false,
      openaiModel: '',
      anthropicApiKeyConfigured: false,
      anthropicModel: '',
      openrouterApiKeyConfigured: false,
      openrouterModel: '',
      reasoningEffort: 'medium',
    })
  })

  it('falls back to the default effort when the stored one is not a supported level', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    getReasoningEffort.mockResolvedValue('xhigh')

    const res = await request(app).get('/api/admin/config/llm')

    expect(res.body.reasoningEffort).toBe('medium')
  })

  it('falls back to the default provider when the stored id is no longer registered', async () => {
    getLlmProvider.mockResolvedValue('gemini')
    getOpenAIApiKey.mockResolvedValue(null)
    getOpenAIModel.mockResolvedValue(null)
    getAnthropicApiKey.mockResolvedValue(null)
    getAnthropicModel.mockResolvedValue(null)
    getOpenRouterApiKey.mockResolvedValue(null)
    getOpenRouterModel.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/llm')

    expect(res.body.provider).toBe('openai')
  })
})

describe('PUT /api/admin/config/llm/provider', () => {
  it('saves a supported provider', async () => {
    const res = await request(app).put('/api/admin/config/llm/provider').send({ provider: 'anthropic' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ provider: 'anthropic' })
    expect(setLlmProvider).toHaveBeenCalledWith('anthropic')
  })

  it('saves OpenRouter as the active provider', async () => {
    const res = await request(app).put('/api/admin/config/llm/provider').send({ provider: 'openrouter' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ provider: 'openrouter' })
    expect(setLlmProvider).toHaveBeenCalledWith('openrouter')
  })

  it('rejects an unsupported provider', async () => {
    expect((await request(app).put('/api/admin/config/llm/provider').send({ provider: 'gemini' })).status).toBe(400)
    expect((await request(app).put('/api/admin/config/llm/provider').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/llm/provider').send({ provider: 42 })).status).toBe(400)
    expect(setLlmProvider).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/config/llm channels', () => {
  it('reports each channel override and whether it can run', async () => {
    getChannelSelection.mockImplementation(async channel =>
      channel === 'bots' ? { provider: 'anthropic', model: 'claude-haiku-5-5' } : { provider: null, model: null }
    )
    isChannelConfigured.mockImplementation(async channel => channel !== 'review')

    const res = await request(app).get('/api/admin/config/llm')

    expect(res.body.channels).toEqual([
      { id: 'chat', provider: '', model: '', configured: true },
      { id: 'bots', provider: 'anthropic', model: 'claude-haiku-5-5', configured: true },
      { id: 'mcp', provider: '', model: '', configured: true },
      { id: 'review', provider: '', model: '', configured: false },
    ])
  })

  it('reports a stored provider that is no longer registered as following the active one', async () => {
    getChannelSelection.mockResolvedValue({ provider: 'gemini', model: null })

    const res = await request(app).get('/api/admin/config/llm')

    expect(res.body.channels.every(channel => channel.provider === '')).toBe(true)
  })
})

describe('PUT /api/admin/config/llm/channels/:channel/provider', () => {
  it('saves a supported provider for the channel', async () => {
    const res = await request(app).put('/api/admin/config/llm/channels/bots/provider').send({ provider: 'anthropic' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ provider: 'anthropic', configured: true })
    expect(setChannelProvider).toHaveBeenCalledTimes(1)
    expect(setChannelProvider).toHaveBeenCalledWith('bots', 'anthropic')
    expect(isChannelConfigured).toHaveBeenCalledWith('bots')
  })

  it('clears the override with an empty string', async () => {
    isChannelConfigured.mockResolvedValue(false)

    const res = await request(app).put('/api/admin/config/llm/channels/mcp/provider').send({ provider: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ provider: '', configured: false })
    expect(setChannelProvider).toHaveBeenCalledWith('mcp', '')
  })

  it('rejects an unsupported provider', async () => {
    for (const provider of ['gemini', 42, undefined]) {
      const res = await request(app).put('/api/admin/config/llm/channels/chat/provider').send({ provider })

      expect(res.status).toBe(400)
    }
    expect(setChannelProvider).not.toHaveBeenCalled()
  })

  it('returns a 404 for an unknown channel', async () => {
    const res = await request(app).put('/api/admin/config/llm/channels/video/provider').send({ provider: 'openai' })

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'LLM channel not found.' })
    expect(setChannelProvider).not.toHaveBeenCalled()
  })

  it('returns a 500 without leaking the error when the write fails', async () => {
    setChannelProvider.mockRejectedValue(new Error('connection refused to db-primary'))

    const res = await request(app).put('/api/admin/config/llm/channels/chat/provider').send({ provider: 'openai' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the channel provider.' })
  })
})

describe('PUT /api/admin/config/llm/channels/:channel/model', () => {
  it('saves a trimmed model id for the channel', async () => {
    const res = await request(app)
      .put('/api/admin/config/llm/channels/review/model')
      .send({ model: '  claude-haiku-5-5  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ model: 'claude-haiku-5-5', configured: true })
    expect(setChannelModel).toHaveBeenCalledTimes(1)
    expect(setChannelModel).toHaveBeenCalledWith('review', 'claude-haiku-5-5')
  })

  it('clears the model with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/llm/channels/chat/model').send({ model: '' })

    expect(res.status).toBe(200)
    expect(setChannelModel).toHaveBeenCalledWith('chat', '')
  })

  it('rejects a model id that is not a single token', async () => {
    expect((await request(app).put('/api/admin/config/llm/channels/chat/model').send({ model: 'a b' })).status).toBe(
      400
    )
    expect((await request(app).put('/api/admin/config/llm/channels/chat/model').send({})).status).toBe(400)
    expect(setChannelModel).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/llm/reasoning-effort', () => {
  it('saves a supported effort level', async () => {
    const res = await request(app).put('/api/admin/config/llm/reasoning-effort').send({ effort: 'high' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ effort: 'high' })
    expect(setReasoningEffort).toHaveBeenCalledWith('high')
  })

  it('rejects a level neither provider is guaranteed to accept', async () => {
    for (const effort of ['xhigh', 'max', 'minimal', 'none', '', 42, undefined]) {
      const res = await request(app).put('/api/admin/config/llm/reasoning-effort').send({ effort })

      expect(res.status).toBe(400)
    }
    expect(setReasoningEffort).not.toHaveBeenCalled()
  })

  it('returns a 500 without leaking the error when the write fails', async () => {
    setReasoningEffort.mockRejectedValue(new Error('connection refused to db-primary'))

    const res = await request(app).put('/api/admin/config/llm/reasoning-effort').send({ effort: 'low' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the reasoning effort.' })
  })
})

describe('PUT /api/admin/config/openai/api-key', () => {
  it('saves a trimmed key', async () => {
    const res = await request(app).put('/api/admin/config/openai/api-key').send({ apiKey: '  sk-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: true })
    expect(setOpenAIApiKey).toHaveBeenCalledWith('sk-new')
  })

  it('clears the key with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/openai/api-key').send({ apiKey: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: false })
    expect(setOpenAIApiKey).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and key-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/openai/api-key').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/openai/api-key').send({ apiKey: 42 })).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/openai/api-key').send({ apiKey: 'has spaces inside' })).status
    ).toBe(400)
    expect(setOpenAIApiKey).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/openai/model', () => {
  it('saves a trimmed model and echoes it back', async () => {
    const res = await request(app).put('/api/admin/config/openai/model').send({ model: '  gpt-5.2-codex  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ model: 'gpt-5.2-codex' })
    expect(setOpenAIModel).toHaveBeenCalledWith('gpt-5.2-codex')
  })

  it('accepts an empty model (clears it — no default)', async () => {
    const res = await request(app).put('/api/admin/config/openai/model').send({ model: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ model: '' })
    expect(setOpenAIModel).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and model-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/openai/model').send({})).status).toBe(400)
    expect((await request(app).put('/api/admin/config/openai/model').send({ model: 'gpt 4 with spaces' })).status).toBe(
      400
    )
    expect(setOpenAIModel).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/anthropic/api-key', () => {
  it('saves a trimmed key', async () => {
    const res = await request(app).put('/api/admin/config/anthropic/api-key').send({ apiKey: '  sk-ant-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: true })
    expect(setAnthropicApiKey).toHaveBeenCalledWith('sk-ant-new')
  })

  it('clears the key with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/anthropic/api-key').send({ apiKey: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: false })
    expect(setAnthropicApiKey).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and key-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/anthropic/api-key').send({})).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/anthropic/api-key').send({ apiKey: 'has spaces inside' })).status
    ).toBe(400)
    expect(setAnthropicApiKey).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/anthropic/model', () => {
  it('saves a trimmed model and echoes it back', async () => {
    const res = await request(app).put('/api/admin/config/anthropic/model').send({ model: '  claude-opus-5  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ model: 'claude-opus-5' })
    expect(setAnthropicModel).toHaveBeenCalledWith('claude-opus-5')
  })

  it('rejects a model-shaped garbage value', async () => {
    expect(
      (await request(app).put('/api/admin/config/anthropic/model').send({ model: 'claude opus with spaces' })).status
    ).toBe(400)
    expect(setAnthropicModel).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/openrouter/api-key', () => {
  it('saves a trimmed key', async () => {
    const res = await request(app).put('/api/admin/config/openrouter/api-key').send({ apiKey: '  sk-or-v1-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: true })
    expect(setOpenRouterApiKey).toHaveBeenCalledWith('sk-or-v1-new')
  })

  it('clears the key with an empty string', async () => {
    const res = await request(app).put('/api/admin/config/openrouter/api-key').send({ apiKey: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: false })
    expect(setOpenRouterApiKey).toHaveBeenCalledWith('')
  })

  it('rejects non-strings and key-shaped garbage', async () => {
    expect((await request(app).put('/api/admin/config/openrouter/api-key').send({})).status).toBe(400)
    expect(
      (await request(app).put('/api/admin/config/openrouter/api-key').send({ apiKey: 'has spaces inside' })).status
    ).toBe(400)
    expect(setOpenRouterApiKey).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/config/openrouter/model', () => {
  it('saves a trimmed slash-separated model id and echoes it back', async () => {
    const res = await request(app)
      .put('/api/admin/config/openrouter/model')
      .send({ model: '  deepseek/deepseek-chat  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ model: 'deepseek/deepseek-chat' })
    expect(setOpenRouterModel).toHaveBeenCalledWith('deepseek/deepseek-chat')
  })

  it('rejects a model-shaped garbage value', async () => {
    expect(
      (await request(app).put('/api/admin/config/openrouter/model').send({ model: 'deepseek chat with spaces' })).status
    ).toBe(400)
    expect(setOpenRouterModel).not.toHaveBeenCalled()
  })
})

const VALID_SUBAGENT = {
  name: 'code_investigator',
  description: 'Owns the codebase and Sentry. Send it a stacktrace to follow or a regression to date.',
  instructions: 'Read the code and report the specific files, lines and commits.',
  provider: 'anthropic',
  model: 'claude-sonnet-5',
  tools: ['search_code', 'get_sentry_issue'],
  exclusive: true,
  enabled: true,
}

function enabledRows(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `specialist_${index}`,
    tools: [],
    exclusive: false,
    enabled: true,
  }))
}

describe('GET /api/admin/subagents', () => {
  it('returns the stored rows, the providers and the global selection in one payload', async () => {
    listSubagents.mockResolvedValue([{ id: 1, name: 'code_investigator', tools: ['search_code'] }])
    getLlmProvider.mockResolvedValue('anthropic')
    getAnthropicModel.mockResolvedValue('claude-opus-5')

    const res = await request(app).get('/api/admin/subagents')

    expect(res.status).toBe(200)
    expect(res.body.subagents).toEqual([{ id: 1, name: 'code_investigator', tools: ['search_code'] }])
    expect(res.body.providers).toEqual([
      { id: 'openai', label: 'OpenAI' },
      { id: 'anthropic', label: 'Anthropic' },
      { id: 'openrouter', label: 'OpenRouter' },
    ])
    expect(res.body.globalProvider).toBe('anthropic')
    expect(res.body.globalModel).toBe('claude-opus-5')
  })

  it('reads the global model of the stored provider, falling back to the default provider', async () => {
    getLlmProvider.mockResolvedValue('gemini')
    getOpenAIModel.mockResolvedValue('gpt-5.2-codex')

    const res = await request(app).get('/api/admin/subagents')

    expect(res.body.globalProvider).toBe('openai')
    expect(res.body.globalModel).toBe('gpt-5.2-codex')
    expect(getAnthropicModel).not.toHaveBeenCalled()
  })

  it('lists the repository tools first and always available, the write tools after the read ones', async () => {
    const res = await request(app).get('/api/admin/subagents')

    const [repo] = res.body.tools.groups
    expect(repo).toEqual({
      id: 'repo',
      label: 'Repositories',
      configured: true,
      tools: [
        'list_repos',
        'get_directory_contents',
        'get_file_contents',
        'search_code',
        'find_files',
        'git_log_file',
        'git_blame',
        'edit_file',
        'write_file',
        'delete_file',
        'continue_pull_request',
        'open_pull_request',
      ],
    })
  })

  it('marks each integration group with whether its credentials are in place', async () => {
    isSentryConfigured.mockResolvedValue(true)
    isNotionConfigured.mockResolvedValue(false)

    const res = await request(app).get('/api/admin/subagents')

    const byId = Object.fromEntries(res.body.tools.groups.map(group => [group.id, group]))
    expect(byId.sentry).toEqual({
      id: 'sentry',
      label: 'Sentry',
      configured: true,
      tools: ['get_sentry_issue', 'search_sentry_issues', 'list_sentry_alerts'],
    })
    expect(byId.notion.configured).toBe(false)
    expect(byId.notion.tools).toEqual(['search_notion_pages', 'get_notion_page'])
  })

  it('offers the AWS tools as a group, configured once the switch is on', async () => {
    isAwsConfigured.mockResolvedValue(true)

    const res = await request(app).get('/api/admin/subagents')

    expect(res.body.tools.groups.find(group => group.id === 'aws')).toEqual({
      id: 'aws',
      label: 'AWS',
      configured: true,
      tools: [
        'aws_list_accounts',
        'aws_list_alarms',
        'aws_list_ecs_clusters',
        'aws_list_ecs_services',
        'aws_get_ecs_service',
        'aws_list_metrics',
        'aws_get_metric_data',
      ],
    })
  })

  it('resolves the granola check against the requesting admin, whose key it is', async () => {
    await request(app).get('/api/admin/subagents')

    expect(isGranolaConfigured).toHaveBeenCalledWith(7)
  })

  it('resolves the gmail and calendar checks against the requesting admin, whose Google account it is', async () => {
    isGmailConfigured.mockResolvedValue(true)

    const res = await request(app).get('/api/admin/subagents')

    const byId = Object.fromEntries(res.body.tools.groups.map(group => [group.id, group]))
    expect(isGmailConfigured).toHaveBeenCalledWith(7)
    expect(isGoogleCalendarConfigured).toHaveBeenCalledWith(7)
    expect(byId.gmail.configured).toBe(true)
    expect(byId['google-calendar'].configured).toBe(false)
  })

  it('resolves the zendesk check against the requesting admin, whose connection it is', async () => {
    isZendeskConfigured.mockResolvedValue(true)

    const res = await request(app).get('/api/admin/subagents')

    expect(isZendeskConfigured).toHaveBeenCalledWith(7)
    expect(res.body.tools.groups.find(group => group.id === 'zendesk')).toEqual({
      id: 'zendesk',
      label: 'Zendesk',
      configured: true,
      tools: [
        'zendesk_get_ticket',
        'zendesk_search_tickets',
        'zendesk_list_views',
        'zendesk_list_view_tickets',
        'zendesk_post_internal_note',
      ],
    })
  })

  it('offers the HubSpot tools as a group, configured only once a key is saved', async () => {
    const withoutKey = await request(app).get('/api/admin/subagents')
    isHubspotConfigured.mockResolvedValue(true)
    const withKey = await request(app).get('/api/admin/subagents')

    const group = withKey.body.tools.groups.find(candidate => candidate.id === 'hubspot')
    expect(withoutKey.body.tools.groups.find(candidate => candidate.id === 'hubspot').configured).toBe(false)
    expect(group.label).toBe('HubSpot')
    expect(group.configured).toBe(true)
    expect(group.tools).toHaveLength(21)
    expect(group.tools).toContain('search_hubspot_records')
    expect(group.tools).toContain('reply_hubspot_conversation')
    expect(isHubspotConfigured).toHaveBeenCalledTimes(2)
  })

  it('offers the Slack reading tools as a group, configured once the bot is', async () => {
    isSlackConfigured.mockResolvedValue(true)

    const res = await request(app).get('/api/admin/subagents')

    expect(res.body.tools.groups.find(group => group.id === 'slack')).toEqual({
      id: 'slack',
      label: 'Slack',
      configured: true,
      tools: ['list_slack_channels', 'read_slack_channel', 'read_slack_thread'],
    })
  })

  it('returns 500 when the rows cannot be read', async () => {
    listSubagents.mockRejectedValue(new Error('db down'))

    const res = await request(app).get('/api/admin/subagents')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to load the subagents.')
  })
})

describe('POST /api/admin/subagents', () => {
  it('stores the normalized definition and returns it', async () => {
    createSubagent.mockResolvedValue({ id: 3, ...VALID_SUBAGENT })

    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, description: `  ${VALID_SUBAGENT.description}  `, model: ' claude-sonnet-5 ' })

    expect(res.status).toBe(201)
    expect(res.body.subagent).toEqual({ id: 3, ...VALID_SUBAGENT })
    expect(createSubagent).toHaveBeenCalledTimes(1)
    expect(createSubagent).toHaveBeenCalledWith(VALID_SUBAGENT)
  })

  it('defaults a definition that omits the flags to shared and enabled', async () => {
    createSubagent.mockResolvedValue({ id: 3 })

    const res = await request(app).post('/api/admin/subagents').send({
      name: 'log_detective',
      description: 'Owns the logs.',
      instructions: 'Search the logs.',
      provider: null,
      model: null,
      tools: [],
    })

    expect(res.status).toBe(201)
    expect(createSubagent).toHaveBeenCalledWith({
      name: 'log_detective',
      description: 'Owns the logs.',
      instructions: 'Search the logs.',
      provider: null,
      model: null,
      tools: [],
      exclusive: false,
      enabled: true,
    })
  })

  it('drops a tool the caller listed twice', async () => {
    createSubagent.mockResolvedValue({ id: 3 })

    await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, tools: ['search_code', 'search_code', 'get_sentry_issue'] })

    expect(createSubagent).toHaveBeenCalledWith(expect.objectContaining({ tools: ['search_code', 'get_sentry_issue'] }))
  })

  it('rejects a name that is not a lowercase underscore identifier', async () => {
    for (const name of ['Code_Investigator', 'code-investigator', 'a', '1code', '', 42, undefined]) {
      const res = await request(app)
        .post('/api/admin/subagents')
        .send({ ...VALID_SUBAGENT, name })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/lowercase letters, numbers and underscores/)
    }
    expect(createSubagent).not.toHaveBeenCalled()
  })

  it('rejects an empty description, because it is the routing signal', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, description: '   ' })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('A description is required — it is what tells the assistant when to use this subagent.')
  })

  it('rejects a description longer than the cap', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, description: 'x'.repeat(1001) })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Description is too long (max 1000 characters).')
  })

  it('rejects missing instructions', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, instructions: '  ' })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Instructions are required.')
  })

  it('rejects a provider that is not registered', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, provider: 'gemini' })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('That is not a supported LLM provider.')
  })

  it('rejects a provider without a model', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, model: null })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Pick both a provider and a model, or leave both empty to follow the global selection.')
  })

  it('rejects a model without a provider', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, provider: null })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Pick both a provider and a model, or leave both empty to follow the global selection.')
  })

  it('rejects an empty or oversized model id', async () => {
    for (const model of ['   ', 'x'.repeat(101), 7]) {
      const res = await request(app)
        .post('/api/admin/subagents')
        .send({ ...VALID_SUBAGENT, model })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('A model is required when you pick a provider.')
    }
  })

  it('stores a null provider and model when both are left empty, to follow the global selection', async () => {
    createSubagent.mockResolvedValue({ id: 3 })

    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, provider: null, model: null })

    expect(res.status).toBe(201)
    expect(createSubagent).toHaveBeenCalledWith(expect.objectContaining({ provider: null, model: null }))
  })

  it('rejects a tool the assistant does not have', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, tools: ['search_code', 'rm_minus_rf'] })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('"rm_minus_rf" is not a tool the assistant can grant.')
  })

  it('rejects the artifact tool, which stays with the main agent', async () => {
    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, tools: ['render_artifact'] })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('"render_artifact" is not a tool the assistant can grant.')
  })

  it('rejects a tools value that is not an array, or one over the cap', async () => {
    const notAnArray = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, tools: 'search_code' })
    expect(notAnArray.status).toBe(400)
    expect(notAnArray.body.error).toBe('Tools must be an array of tool names.')

    const tooMany = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, tools: Array.from({ length: 41 }, () => 'search_code') })
    expect(tooMany.status).toBe(400)
    expect(tooMany.body.error).toBe('A subagent can hold at most 40 tools.')
  })

  it('rejects non-boolean flags', async () => {
    const exclusive = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, exclusive: 'yes' })
    expect(exclusive.status).toBe(400)
    expect(exclusive.body.error).toBe('Exclusive must be true or false.')

    const enabled = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, enabled: 'yes' })
    expect(enabled.status).toBe(400)
    expect(enabled.body.error).toBe('Enabled must be true or false.')
  })

  it('refuses to claim a tool another enabled subagent already owns exclusively', async () => {
    listSubagents.mockResolvedValue([
      { id: 1, name: 'context_gatherer', tools: ['get_sentry_issue'], exclusive: true, enabled: true },
    ])

    const res = await request(app).post('/api/admin/subagents').send(VALID_SUBAGENT)

    expect(res.status).toBe(409)
    expect(res.body.error).toBe(
      '"get_sentry_issue" already belongs to the subagent "context_gatherer". A tool can only be taken away from the main agent once.'
    )
    expect(createSubagent).not.toHaveBeenCalled()
  })

  it('lets two subagents share a tool when neither takes it away', async () => {
    listSubagents.mockResolvedValue([
      { id: 1, name: 'context_gatherer', tools: ['search_code'], exclusive: false, enabled: true },
    ])
    createSubagent.mockResolvedValue({ id: 3 })

    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, exclusive: false })

    expect(res.status).toBe(201)
  })

  it('ignores a disabled owner, whose tools are back with the main agent', async () => {
    listSubagents.mockResolvedValue([
      { id: 1, name: 'context_gatherer', tools: ['search_code'], exclusive: true, enabled: false },
    ])
    createSubagent.mockResolvedValue({ id: 3 })

    const res = await request(app).post('/api/admin/subagents').send(VALID_SUBAGENT)

    expect(res.status).toBe(201)
  })

  it('refuses to enable a ninth subagent', async () => {
    listSubagents.mockResolvedValue(enabledRows(8))

    const res = await request(app).post('/api/admin/subagents').send(VALID_SUBAGENT)

    expect(res.status).toBe(422)
    expect(res.body.error).toBe('You can have at most 8 enabled subagents. Disable one first.')
    expect(createSubagent).not.toHaveBeenCalled()
  })

  it('lets a disabled draft past the cap', async () => {
    listSubagents.mockResolvedValue(enabledRows(8))
    createSubagent.mockResolvedValue({ id: 9 })

    const res = await request(app)
      .post('/api/admin/subagents')
      .send({ ...VALID_SUBAGENT, enabled: false })

    expect(res.status).toBe(201)
  })

  it('reports a duplicate name as a conflict', async () => {
    createSubagent.mockRejectedValue(Object.assign(new Error('duplicate key'), { code: '23505' }))

    const res = await request(app).post('/api/admin/subagents').send(VALID_SUBAGENT)

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('A subagent with this name already exists.')
  })

  it('returns a generic 500 when the insert fails for another reason', async () => {
    createSubagent.mockRejectedValue(new Error('db down'))

    const res = await request(app).post('/api/admin/subagents').send(VALID_SUBAGENT)

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to create the subagent.')
  })
})

describe('PUT /api/admin/subagents/:id', () => {
  it('updates the row and returns it', async () => {
    updateSubagent.mockResolvedValue({ id: 4, ...VALID_SUBAGENT })

    const res = await request(app).put('/api/admin/subagents/4').send(VALID_SUBAGENT)

    expect(res.status).toBe(200)
    expect(res.body.subagent).toEqual({ id: 4, ...VALID_SUBAGENT })
    expect(updateSubagent).toHaveBeenCalledWith(4, VALID_SUBAGENT)
  })

  it('rejects an id that is not a number', async () => {
    const res = await request(app).put('/api/admin/subagents/abc').send(VALID_SUBAGENT)

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Invalid subagent ID.')
    expect(updateSubagent).not.toHaveBeenCalled()
  })

  it('validates the body before touching the database', async () => {
    const res = await request(app)
      .put('/api/admin/subagents/4')
      .send({ ...VALID_SUBAGENT, name: 'Nope' })

    expect(res.status).toBe(400)
    expect(updateSubagent).not.toHaveBeenCalled()
  })

  it('does not treat the row being edited as a competing owner', async () => {
    listSubagents.mockResolvedValue([
      { id: 4, name: 'code_investigator', tools: ['search_code'], exclusive: true, enabled: true },
    ])
    updateSubagent.mockResolvedValue({ id: 4 })

    const res = await request(app).put('/api/admin/subagents/4').send(VALID_SUBAGENT)

    expect(res.status).toBe(200)
  })

  it('refuses to claim a tool another enabled subagent owns exclusively', async () => {
    listSubagents.mockResolvedValue([
      { id: 1, name: 'context_gatherer', tools: ['search_code'], exclusive: true, enabled: true },
      { id: 4, name: 'code_investigator', tools: [], exclusive: true, enabled: true },
    ])

    const res = await request(app).put('/api/admin/subagents/4').send(VALID_SUBAGENT)

    expect(res.status).toBe(409)
    expect(updateSubagent).not.toHaveBeenCalled()
  })

  it('refuses to enable a row that would be the ninth', async () => {
    listSubagents.mockResolvedValue([...enabledRows(8), { id: 99, name: 'draft', tools: [], enabled: false }])

    const res = await request(app)
      .put('/api/admin/subagents/99')
      .send({ ...VALID_SUBAGENT, exclusive: false })

    expect(res.status).toBe(422)
    expect(updateSubagent).not.toHaveBeenCalled()
  })

  it('lets an already enabled row be saved again at the cap', async () => {
    listSubagents.mockResolvedValue(enabledRows(8))
    updateSubagent.mockResolvedValue({ id: 8 })

    const res = await request(app)
      .put('/api/admin/subagents/8')
      .send({ ...VALID_SUBAGENT, exclusive: false })

    expect(res.status).toBe(200)
  })

  it('returns 404 when no row matches', async () => {
    updateSubagent.mockResolvedValue(null)

    const res = await request(app).put('/api/admin/subagents/99').send(VALID_SUBAGENT)

    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Subagent not found.')
  })

  it('reports a duplicate name as a conflict', async () => {
    updateSubagent.mockRejectedValue(Object.assign(new Error('duplicate key'), { code: '23505' }))

    const res = await request(app).put('/api/admin/subagents/4').send(VALID_SUBAGENT)

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('A subagent with this name already exists.')
  })

  it('returns a generic 500 when the update fails', async () => {
    updateSubagent.mockRejectedValue(new Error('db down'))

    const res = await request(app).put('/api/admin/subagents/4').send(VALID_SUBAGENT)

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to update the subagent.')
  })
})

describe('DELETE /api/admin/subagents/:id', () => {
  it('deletes the row', async () => {
    deleteSubagent.mockResolvedValue(true)

    const res = await request(app).delete('/api/admin/subagents/4')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ deleted: true })
    expect(deleteSubagent).toHaveBeenCalledWith(4)
  })

  it('rejects an id that is not a number', async () => {
    const res = await request(app).delete('/api/admin/subagents/abc')

    expect(res.status).toBe(400)
    expect(deleteSubagent).not.toHaveBeenCalled()
  })

  it('returns 404 when no row matched', async () => {
    deleteSubagent.mockResolvedValue(false)

    const res = await request(app).delete('/api/admin/subagents/99')

    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Subagent not found.')
  })

  it('returns a generic 500 when the delete fails', async () => {
    deleteSubagent.mockRejectedValue(new Error('db down'))

    const res = await request(app).delete('/api/admin/subagents/4')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to delete the subagent.')
  })
})

describe('PUT /api/admin/agent/tools', () => {
  beforeEach(() => {
    getMainAgentTools.mockReset().mockResolvedValue(null)
    setMainAgentTools.mockReset().mockResolvedValue(undefined)
  })

  it('stores the allowlist it was given', async () => {
    const res = await request(app)
      .put('/api/admin/agent/tools')
      .send({ tools: ['search_code', 'get_sentry_issue'] })

    expect(res.status).toBe(200)
    expect(res.body.tools).toEqual(['search_code', 'get_sentry_issue'])
    expect(setMainAgentTools).toHaveBeenCalledWith(['search_code', 'get_sentry_issue'])
  })

  it('clears the allowlist with null so every tool is allowed again', async () => {
    const res = await request(app).put('/api/admin/agent/tools').send({ tools: null })

    expect(res.status).toBe(200)
    expect(res.body.tools).toBeNull()
    expect(setMainAgentTools).toHaveBeenCalledWith(null)
  })

  it('stores an empty allowlist as an empty list', async () => {
    const res = await request(app).put('/api/admin/agent/tools').send({ tools: [] })

    expect(res.status).toBe(200)
    expect(setMainAgentTools).toHaveBeenCalledWith([])
  })

  it('grants the repository write tools like any other tool', async () => {
    const res = await request(app)
      .put('/api/admin/agent/tools')
      .send({ tools: ['search_code', 'edit_file', 'open_pull_request'] })

    expect(res.status).toBe(200)
    expect(setMainAgentTools).toHaveBeenCalledTimes(1)
    expect(setMainAgentTools).toHaveBeenCalledWith(['search_code', 'edit_file', 'open_pull_request'])
  })

  it('drops a duplicate without complaining', async () => {
    await request(app)
      .put('/api/admin/agent/tools')
      .send({ tools: ['search_code', 'search_code'] })

    expect(setMainAgentTools).toHaveBeenCalledWith(['search_code'])
  })

  it('rejects a tool the assistant does not have', async () => {
    const res = await request(app)
      .put('/api/admin/agent/tools')
      .send({ tools: ['drop_database'] })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('"drop_database" is not a tool the assistant can grant.')
    expect(setMainAgentTools).not.toHaveBeenCalled()
  })

  it('rejects anything that is not a list', async () => {
    const res = await request(app).put('/api/admin/agent/tools').send({ tools: 'search_code' })

    expect(res.status).toBe(400)
    expect(setMainAgentTools).not.toHaveBeenCalled()
  })

  it('returns a generic error when the write fails', async () => {
    setMainAgentTools.mockRejectedValue(new Error('nope'))

    const res = await request(app)
      .put('/api/admin/agent/tools')
      .send({ tools: ['search_code'] })

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Failed to save the main agent tools.')
  })
})

describe('GET /api/admin/subagents main agent tools', () => {
  it('returns the stored allowlist alongside the subagents', async () => {
    getMainAgentTools.mockResolvedValue(['search_code'])

    const res = await request(app).get('/api/admin/subagents')

    expect(res.status).toBe(200)
    expect(res.body.mainAgentTools).toEqual(['search_code'])
  })

  it('returns null when no allowlist was ever saved', async () => {
    getMainAgentTools.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/subagents')

    expect(res.body.mainAgentTools).toBeNull()
  })
})
