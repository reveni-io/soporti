import * as notion from '../notion/client.js'
import * as postgres from '../postgres/client.js'
import * as helpjuice from '../helpjuice/client.js'
import * as shopify from '../shopify/client.js'
import * as googleDrive from '../google-drive/client.js'
import * as shortcut from '../shortcut/client.js'
import * as sentry from '../sentry/client.js'
import * as betterstack from '../betterstack/client.js'
import * as aws from '../aws/client.js'
import * as granola from '../granola/client.js'
import * as gmail from '../gmail/client.js'
import * as googleCalendar from '../google-calendar/client.js'
import * as figma from '../figma/client.js'
import * as zendesk from '../zendesk/client.js'
import * as sendcloud from '../sendcloud/client.js'
import * as hubspot from '../hubspot/client.js'
import * as webSearch from '../web-search/client.js'
import { isSlackConfigured } from '../slack/settings.js'
import { ALWAYS_AVAILABLE_INTEGRATIONS, INTEGRATIONS } from '../agent/integrations.js'

export const GITHUB_INTEGRATION_ID = 'github'

function catalogEntry(id, description, isConfigured) {
  return {
    id,
    name: INTEGRATIONS[id].label,
    description,
    selectable: !ALWAYS_AVAILABLE_INTEGRATIONS.has(id),
    isConfigured,
  }
}

const CATALOG = [
  {
    id: GITHUB_INTEGRATION_ID,
    name: 'GitHub',
    description: 'Explore repositories, read files, and search code',
    selectable: false,
    isConfigured: async () => true,
  },
  catalogEntry('notion', 'Search and read Notion pages', notion.isConfigured),
  catalogEntry('postgres', 'Query and explore the connected PostgreSQL databases', postgres.isConfigured),
  catalogEntry('helpjuice', 'Search and read help center articles', helpjuice.isConfigured),
  catalogEntry('shopify', 'Query Shopify orders, products, and webhooks (read-only)', shopify.isConfigured),
  catalogEntry('google-drive', 'Search, browse and read Google Drive documents', googleDrive.isConfigured),
  catalogEntry('shortcut', 'Look up stories, epics, and iterations', shortcut.isConfigured),
  catalogEntry('sentry', 'Inspect production errors and issues', sentry.isConfigured),
  catalogEntry('granola', 'Search and read your own meeting notes', granola.isConfigured),
  catalogEntry(
    'gmail',
    'Search and read your own Gmail, save replies as drafts or send them, and label emails',
    gmail.isConfigured
  ),
  catalogEntry(
    'google-calendar',
    'Read your own calendar and check availability, read-only',
    googleCalendar.isConfigured
  ),
  catalogEntry('betterstack', 'Search and query application logs', betterstack.isConfigured),
  catalogEntry('aws', 'Check CloudWatch alarms, ECS services and metrics (read-only)', aws.isConfigured),
  catalogEntry('figma', 'Look at Figma designs, render screenshots and read their comments', figma.isConfigured),
  catalogEntry(
    'zendesk',
    'Read and search your own Zendesk tickets and views, and post internal notes on them',
    zendesk.isConfigured
  ),
  catalogEntry(
    'sendcloud',
    'Track parcels, returns and shipping methods across the linked Sendcloud accounts (read-only)',
    sendcloud.isConfigured
  ),
  catalogEntry('hubspot', 'Search and read HubSpot CRM records, and write what /admin allows', hubspot.isConfigured),
  catalogEntry('slack', 'Read the public Slack channels the bot is in, threads included', isSlackConfigured),
  catalogEntry('web-search', 'Search the web and read public pages', webSearch.isConfigured),
]

export async function listConfiguredIntegrations(userId) {
  const configured = await Promise.all(CATALOG.map(integration => integration.isConfigured(userId)))

  return CATALOG.filter((_, index) => configured[index]).map(({ id, name, description, selectable }) => ({
    id,
    name,
    description,
    selectable,
  }))
}
