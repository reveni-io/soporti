import { describe, it, expect, vi, beforeEach } from 'vitest'

const isLlmConfigured = vi.fn()
const getGithubToken = vi.fn()
const isDriveConfigured = vi.fn()
const isNotionConfigured = vi.fn()
const isHelpjuiceConfigured = vi.fn()
const isPostgresConfigured = vi.fn()
const isShopifyConfigured = vi.fn()
const isSendcloudConfigured = vi.fn()
const isHubspotConfigured = vi.fn()
const isShortcutConfigured = vi.fn()
const isFigmaConfigured = vi.fn()
const isSentryConfigured = vi.fn()
const isBetterstackConfigured = vi.fn()
const isAwsConfigured = vi.fn()
const isSlackConfigured = vi.fn()
const isWebSearchConfigured = vi.fn()
const getLangfuseConfig = vi.fn()

vi.mock('../llm/model.js', () => ({ isConfigured: isLlmConfigured }))
vi.mock('../github/settings.js', () => ({ getGithubToken }))
vi.mock('../google-drive/settings.js', () => ({ isDriveConfigured }))
vi.mock('../notion/settings.js', () => ({ isNotionConfigured }))
vi.mock('../helpjuice/settings.js', () => ({ isHelpjuiceConfigured }))
vi.mock('../postgres/settings.js', () => ({ isPostgresConfigured }))
vi.mock('../shopify/settings.js', () => ({ isShopifyConfigured }))
vi.mock('../sendcloud/settings.js', () => ({ isSendcloudConfigured }))
vi.mock('../hubspot/settings.js', () => ({ isHubspotConfigured }))
vi.mock('../shortcut/settings.js', () => ({ isShortcutConfigured }))
vi.mock('../figma/settings.js', () => ({ isFigmaConfigured }))
vi.mock('../sentry/settings.js', () => ({ isSentryConfigured }))
vi.mock('../betterstack/settings.js', () => ({ isBetterstackConfigured }))
vi.mock('../aws/settings.js', () => ({ isAwsConfigured }))
vi.mock('../slack/settings.js', () => ({ isSlackConfigured }))
vi.mock('../web-search/client.js', () => ({ isConfigured: isWebSearchConfigured }))
vi.mock('../langfuse/settings.js', async () => {
  const actual = await vi.importActual('../langfuse/settings.js')
  return { getLangfuseConfig, isLangfuseConfigured: actual.isLangfuseConfigured }
})

const { getSetupStatus } = await import('./setup-status.js')

const CHECKS = [
  isLlmConfigured,
  isDriveConfigured,
  isNotionConfigured,
  isHelpjuiceConfigured,
  isPostgresConfigured,
  isShopifyConfigured,
  isSendcloudConfigured,
  isHubspotConfigured,
  isShortcutConfigured,
  isFigmaConfigured,
  isSentryConfigured,
  isBetterstackConfigured,
  isAwsConfigured,
  isSlackConfigured,
  isWebSearchConfigured,
]

beforeEach(() => {
  vi.clearAllMocks()
  CHECKS.forEach(check => check.mockResolvedValue(false))
  getGithubToken.mockResolvedValue(null)
  getLangfuseConfig.mockResolvedValue({ publicKey: null, secretKey: null, host: null })
})

describe('getSetupStatus', () => {
  it('reports every admin section that can be configured, keyed by its path', async () => {
    isLlmConfigured.mockResolvedValue(true)
    isSentryConfigured.mockResolvedValue(true)
    isWebSearchConfigured.mockResolvedValue(true)
    getGithubToken.mockResolvedValue('ghp_token')

    const status = await getSetupStatus()

    expect(status).toEqual({
      llm: true,
      github: true,
      'google-drive': false,
      notion: false,
      helpjuice: false,
      database: false,
      shopify: false,
      sendcloud: false,
      hubspot: false,
      shortcut: false,
      figma: false,
      sentry: true,
      betterstack: false,
      aws: false,
      slack: false,
      'web-search': true,
      langfuse: false,
    })
  })

  it('counts Langfuse as configured only with both keys and the host', async () => {
    getLangfuseConfig.mockResolvedValueOnce({ publicKey: 'pk', secretKey: 'sk', host: null })
    expect((await getSetupStatus()).langfuse).toBe(false)

    getLangfuseConfig.mockResolvedValueOnce({ publicKey: 'pk', secretKey: 'sk', host: 'https://cloud.langfuse.com' })
    expect((await getSetupStatus()).langfuse).toBe(true)
  })

  it('logs a check that fails and reports that section as not configured', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('config table unavailable')
    isNotionConfigured.mockRejectedValue(failure)
    isSlackConfigured.mockResolvedValue(true)

    const status = await getSetupStatus()

    expect(status.notion).toBe(false)
    expect(status.slack).toBe(true)
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('Failed to check whether notion is configured:', failure)
    consoleError.mockRestore()
  })
})
