import { describe, it, expect, vi, beforeEach } from 'vitest'

const notionIsConfigured = vi.fn()
const postgresIsConfigured = vi.fn()
const helpjuiceIsConfigured = vi.fn()
const shopifyIsConfigured = vi.fn()
const googleDriveIsConfigured = vi.fn()
const shortcutIsConfigured = vi.fn()
const sentryIsConfigured = vi.fn()
const betterstackIsConfigured = vi.fn()
const awsIsConfigured = vi.fn()
const granolaIsConfigured = vi.fn()
const gmailIsConfigured = vi.fn()
const googleCalendarIsConfigured = vi.fn()
const figmaIsConfigured = vi.fn()
const zendeskIsConfigured = vi.fn()
const sendcloudIsConfigured = vi.fn()
const hubspotIsConfigured = vi.fn()
const isSlackConfigured = vi.fn()
const webSearchIsConfigured = vi.fn()

vi.mock('../notion/client.js', () => ({ isConfigured: (...args) => notionIsConfigured(...args) }))
vi.mock('../postgres/client.js', () => ({ isConfigured: (...args) => postgresIsConfigured(...args) }))
vi.mock('../helpjuice/client.js', () => ({ isConfigured: (...args) => helpjuiceIsConfigured(...args) }))
vi.mock('../shopify/client.js', () => ({ isConfigured: (...args) => shopifyIsConfigured(...args) }))
vi.mock('../google-drive/client.js', () => ({ isConfigured: (...args) => googleDriveIsConfigured(...args) }))
vi.mock('../shortcut/client.js', () => ({ isConfigured: (...args) => shortcutIsConfigured(...args) }))
vi.mock('../sentry/client.js', () => ({ isConfigured: (...args) => sentryIsConfigured(...args) }))
vi.mock('../betterstack/client.js', () => ({ isConfigured: (...args) => betterstackIsConfigured(...args) }))
vi.mock('../aws/client.js', () => ({ isConfigured: (...args) => awsIsConfigured(...args) }))
vi.mock('../granola/client.js', () => ({ isConfigured: (...args) => granolaIsConfigured(...args) }))
vi.mock('../gmail/client.js', () => ({ isConfigured: (...args) => gmailIsConfigured(...args) }))
vi.mock('../google-calendar/client.js', () => ({ isConfigured: (...args) => googleCalendarIsConfigured(...args) }))
vi.mock('../figma/client.js', () => ({ isConfigured: (...args) => figmaIsConfigured(...args) }))
vi.mock('../zendesk/client.js', () => ({ isConfigured: (...args) => zendeskIsConfigured(...args) }))
vi.mock('../sendcloud/client.js', () => ({ isConfigured: (...args) => sendcloudIsConfigured(...args) }))
vi.mock('../hubspot/client.js', () => ({ isConfigured: (...args) => hubspotIsConfigured(...args) }))
vi.mock('../slack/settings.js', () => ({ isSlackConfigured: (...args) => isSlackConfigured(...args) }))
vi.mock('../web-search/client.js', () => ({ isConfigured: (...args) => webSearchIsConfigured(...args) }))

const { listConfiguredIntegrations, GITHUB_INTEGRATION_ID } = await import('./catalog.js')

function configureAll(value) {
  notionIsConfigured.mockResolvedValue(value)
  postgresIsConfigured.mockResolvedValue(value)
  helpjuiceIsConfigured.mockResolvedValue(value)
  shopifyIsConfigured.mockResolvedValue(value)
  googleDriveIsConfigured.mockResolvedValue(value)
  shortcutIsConfigured.mockResolvedValue(value)
  sentryIsConfigured.mockResolvedValue(value)
  betterstackIsConfigured.mockResolvedValue(value)
  awsIsConfigured.mockResolvedValue(value)
  granolaIsConfigured.mockResolvedValue(value)
  gmailIsConfigured.mockResolvedValue(value)
  googleCalendarIsConfigured.mockResolvedValue(value)
  figmaIsConfigured.mockResolvedValue(value)
  zendeskIsConfigured.mockResolvedValue(value)
  sendcloudIsConfigured.mockResolvedValue(value)
  hubspotIsConfigured.mockResolvedValue(value)
  isSlackConfigured.mockResolvedValue(value)
  webSearchIsConfigured.mockResolvedValue(value)
}

beforeEach(() => vi.clearAllMocks())

describe('listConfiguredIntegrations', () => {
  it('lists every configured integration with its name and description', async () => {
    configureAll(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(integrations.map(integration => integration.id)).toEqual([
      'github',
      'notion',
      'postgres',
      'helpjuice',
      'shopify',
      'google-drive',
      'shortcut',
      'sentry',
      'granola',
      'gmail',
      'google-calendar',
      'betterstack',
      'aws',
      'figma',
      'zendesk',
      'sendcloud',
      'hubspot',
      'slack',
      'web-search',
    ])
    expect(integrations.find(integration => integration.id === 'betterstack')).toEqual({
      id: 'betterstack',
      name: 'Better Stack',
      description: 'Search and query application logs',
      selectable: true,
    })
    expect(integrations.find(integration => integration.id === 'aws')).toEqual({
      id: 'aws',
      name: 'AWS',
      description: 'Check CloudWatch alarms, ECS services and metrics (read-only)',
      selectable: true,
    })
  })

  it('marks always-on integrations as not selectable', async () => {
    configureAll(true)

    const selectableById = Object.fromEntries(
      (await listConfiguredIntegrations(7)).map(integration => [integration.id, integration.selectable])
    )

    expect(selectableById).toEqual({
      github: false,
      shortcut: false,
      sentry: false,
      notion: true,
      postgres: true,
      helpjuice: true,
      shopify: true,
      'google-drive': true,
      granola: true,
      gmail: true,
      'google-calendar': true,
      betterstack: true,
      aws: true,
      figma: true,
      zendesk: true,
      sendcloud: true,
      hubspot: true,
      slack: true,
      'web-search': false,
    })
  })

  it('always lists GitHub, even with nothing else configured', async () => {
    configureAll(false)

    const integrations = await listConfiguredIntegrations(7)

    expect(integrations.map(integration => integration.id)).toEqual([GITHUB_INTEGRATION_ID])
  })

  it('drops the integrations that are not configured', async () => {
    configureAll(false)
    notionIsConfigured.mockResolvedValue(true)
    sentryIsConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(integrations.map(integration => integration.id)).toEqual(['github', 'notion', 'sentry'])
  })

  it('checks Granola for the requesting user', async () => {
    configureAll(false)
    granolaIsConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(granolaIsConfigured).toHaveBeenCalledWith(7)
    expect(integrations.map(integration => integration.id)).toEqual(['github', 'granola'])
  })

  it('checks Gmail and Google Calendar against the Google connection of the requesting user', async () => {
    configureAll(false)
    gmailIsConfigured.mockResolvedValue(true)
    googleCalendarIsConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(gmailIsConfigured).toHaveBeenCalledWith(7)
    expect(googleCalendarIsConfigured).toHaveBeenCalledWith(7)
    expect(integrations.slice(1)).toEqual([
      {
        id: 'gmail',
        name: 'Gmail',
        description: 'Search and read your own Gmail, save replies as drafts or send them, and label emails',
        selectable: true,
      },
      {
        id: 'google-calendar',
        name: 'Google Calendar',
        description: 'Read your own calendar and check availability, read-only',
        selectable: true,
      },
    ])
  })

  it('checks Zendesk for the requesting user', async () => {
    configureAll(false)
    zendeskIsConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(zendeskIsConfigured).toHaveBeenCalledWith(7)
    expect(integrations.map(integration => integration.id)).toEqual(['github', 'zendesk'])
  })

  it('lists Sendcloud once an account is linked', async () => {
    configureAll(false)
    sendcloudIsConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(integrations.find(integration => integration.id === 'sendcloud')).toEqual({
      id: 'sendcloud',
      name: 'Sendcloud',
      description: 'Track parcels, returns and shipping methods across the linked Sendcloud accounts (read-only)',
      selectable: true,
    })
  })

  it('lists HubSpot once a key is saved', async () => {
    configureAll(false)
    hubspotIsConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(hubspotIsConfigured).toHaveBeenCalledTimes(1)
    expect(integrations.map(integration => integration.id)).toEqual(['github', 'hubspot'])
    expect(integrations.find(integration => integration.id === 'hubspot')).toEqual({
      id: 'hubspot',
      name: 'HubSpot',
      description: 'Search and read HubSpot CRM records, and write what /admin allows',
      selectable: true,
    })
  })

  it('lists Slack once the bot is configured', async () => {
    configureAll(false)
    isSlackConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(isSlackConfigured).toHaveBeenCalledTimes(1)
    expect(integrations.slice(1)).toEqual([
      {
        id: 'slack',
        name: 'Slack',
        description: 'Read the public Slack channels the bot is in, threads included',
        selectable: true,
      },
    ])
  })

  it('lists web search, always on, once its provider has a key', async () => {
    configureAll(false)
    webSearchIsConfigured.mockResolvedValue(true)

    const integrations = await listConfiguredIntegrations(7)

    expect(webSearchIsConfigured).toHaveBeenCalledTimes(1)
    expect(integrations.slice(1)).toEqual([
      {
        id: 'web-search',
        name: 'Web search',
        description: 'Search the web and read public pages',
        selectable: false,
      },
    ])
  })
})
