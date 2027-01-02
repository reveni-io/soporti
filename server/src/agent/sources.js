import {
  GMAIL_ARCHIVE_TOOL_NAME,
  GMAIL_DRAFT_TOOL_NAME,
  GMAIL_LABEL_TOOL_NAME,
  GMAIL_SEND_DRAFT_TOOL_NAME,
  GMAIL_SEND_TOOL_NAME,
  MAX_SOURCES,
  MAX_SOURCE_LENGTH,
  SLACK_POST_TOOL_NAME,
} from '../constants.js'
import { INTEGRATIONS } from './integrations.js'

export const YOLO_SOURCE = 'yolo'

export function isSourceList(sources) {
  if (!Array.isArray(sources) || sources.length > MAX_SOURCES) return false
  return sources.every(source => typeof source === 'string' && source.length > 0 && source.length <= MAX_SOURCE_LENGTH)
}

export function isYoloMode(selectedSources) {
  return Array.isArray(selectedSources) && selectedSources.includes(YOLO_SOURCE)
}

export const INTEGRATION_PREFIX = 'integration:'

export function buildSourcePolicy(selectedSources, { keepsEveryRepo = false } = {}) {
  const list = Array.isArray(selectedSources) ? selectedSources.filter(s => typeof s === 'string') : []
  const unrestricted = list.length === 0 || list.includes(YOLO_SOURCE)
  const repos = list.filter(s => s !== YOLO_SOURCE && !s.startsWith(INTEGRATION_PREFIX))
  const integrations = list.filter(s => s.startsWith(INTEGRATION_PREFIX)).map(s => s.slice(INTEGRATION_PREFIX.length))
  const everyRepo = keepsEveryRepo && repos.length === 0

  return { unrestricted, everyRepo, repos, integrations }
}

const REPO_TOOLS = new Set([
  'get_directory_contents',
  'get_file_contents',
  'search_code',
  'list_merged_pull_requests',
  'get_pull_request',
  'list_commits',
  'get_commit',
])

export const INTEGRATION_WRITE_TOOL_NAMES = {
  shortcut: [
    'get_my_shortcut_member',
    'list_shortcut_teams',
    'create_shortcut_story',
    'update_shortcut_story',
    'add_shortcut_comment',
  ],
  figma: ['post_figma_comment'],
  gmail: [
    GMAIL_DRAFT_TOOL_NAME,
    GMAIL_SEND_TOOL_NAME,
    GMAIL_SEND_DRAFT_TOOL_NAME,
    GMAIL_LABEL_TOOL_NAME,
    GMAIL_ARCHIVE_TOOL_NAME,
  ],
  zendesk: ['zendesk_post_internal_note'],
  hubspot: [
    'create_hubspot_record',
    'update_hubspot_record',
    'associate_hubspot_records',
    'archive_hubspot_record',
    'remove_hubspot_association',
    'merge_hubspot_records',
    'update_hubspot_list_membership',
    'reply_hubspot_conversation',
  ],
}

export const OPEN_PULL_REQUEST_TOOL_NAME = 'open_pull_request'

export const REPO_WRITE_TOOL_NAMES = [
  'edit_file',
  'write_file',
  'delete_file',
  'continue_pull_request',
  OPEN_PULL_REQUEST_TOOL_NAME,
]

export const WRITE_TOOL_NAMES = [
  ...Object.values(INTEGRATION_WRITE_TOOL_NAMES).flat(),
  ...REPO_WRITE_TOOL_NAMES,
  SLACK_POST_TOOL_NAME,
]

export function guardRepoSelection(allowedRepos) {
  return function guard(run) {
    return async input => {
      if (allowedRepos && !allowedRepos.includes(input.repo)) {
        return JSON.stringify({
          error: `Repository "${input.repo}" is not among the sources selected for this conversation. Allowed repositories: ${allowedRepos.join(', ')}.`,
        })
      }

      return run(input)
    }
  }
}

export function hasWriteTools(integrationId, toolNames) {
  return (INTEGRATION_WRITE_TOOL_NAMES[integrationId] ?? []).some(name => toolNames.has(name))
}

export const INTEGRATION_TOOL_NAMES = {
  shortcut: [
    'get_shortcut_story',
    'get_shortcut_story_comments',
    'search_shortcut_stories',
    'list_shortcut_iterations',
    'get_shortcut_iteration_stories',
    'list_shortcut_epics',
    'get_shortcut_epic',
    'list_shortcut_members',
    ...INTEGRATION_WRITE_TOOL_NAMES.shortcut,
  ],
  notion: ['search_notion_pages', 'get_notion_page'],
  'google-drive': ['search_drive_files', 'get_drive_file', 'list_drive_files'],
  postgres: [
    'list_databases',
    'list_database_schemas',
    'list_database_tables',
    'describe_database_table',
    'query_database',
  ],
  sentry: ['get_sentry_issue', 'search_sentry_issues', 'list_sentry_alerts'],
  betterstack: ['list_log_sources', 'describe_log_source', 'search_logs', 'query_logs'],
  aws: [
    'aws_list_accounts',
    'aws_list_alarms',
    'aws_list_ecs_clusters',
    'aws_list_ecs_services',
    'aws_get_ecs_service',
    'aws_list_metrics',
    'aws_get_metric_data',
  ],
  helpjuice: ['search_helpjuice_articles', 'get_helpjuice_article'],
  granola: ['search_granola_notes', 'get_granola_note'],
  gmail: ['search_gmail_messages', 'get_gmail_thread', 'read_gmail_attachment', ...INTEGRATION_WRITE_TOOL_NAMES.gmail],
  'google-calendar': ['list_calendar_events', 'query_calendar_free_busy'],
  zendesk: [
    'zendesk_get_ticket',
    'zendesk_search_tickets',
    'zendesk_list_views',
    'zendesk_list_view_tickets',
    ...INTEGRATION_WRITE_TOOL_NAMES.zendesk,
  ],
  sendcloud: [
    'sendcloud_list_accounts',
    'sendcloud_search_parcels',
    'sendcloud_get_parcel',
    'sendcloud_get_tracking',
    'sendcloud_list_returns',
    'sendcloud_get_return',
    'sendcloud_list_shipping_methods',
    'sendcloud_list_shipping_products',
    'sendcloud_get_pickup',
    'sendcloud_search_service_points',
    'sendcloud_get_service_point',
    'sendcloud_validate_address',
    'sendcloud_get_integration',
  ],
  hubspot: [
    'search_hubspot_records',
    'get_hubspot_record',
    'get_hubspot_timeline',
    'describe_hubspot_object',
    'list_hubspot_owners',
    'list_hubspot_custom_objects',
    'list_hubspot_lists',
    'get_hubspot_list_members',
    'list_hubspot_conversations',
    'get_hubspot_conversation',
    'list_hubspot_campaigns',
    'get_hubspot_marketing_email',
    'hubspot_api_get',
    ...INTEGRATION_WRITE_TOOL_NAMES.hubspot,
  ],
  figma: [
    'get_figma_file',
    'get_figma_node',
    'get_figma_screenshot',
    'list_figma_comments',
    ...INTEGRATION_WRITE_TOOL_NAMES.figma,
  ],
  shopify: [
    'get_shopify_order',
    'search_shopify_orders',
    'get_shopify_product',
    'get_shopify_webhooks',
    'shopify_graphql_query',
  ],
  slack: ['list_slack_channels', 'read_slack_channel', 'read_slack_thread'],
  'web-search': ['web_search', 'read_web_pages', 'crawl_website'],
}

const TOOL_TO_INTEGRATION = Object.fromEntries(
  Object.entries(INTEGRATION_TOOL_NAMES).flatMap(([id, names]) => names.map(name => [name, INTEGRATIONS[id].label]))
)

function parseArgs(rawArgs) {
  if (!rawArgs) return {}
  if (typeof rawArgs === 'object') return rawArgs
  try {
    return JSON.parse(rawArgs)
  } catch {
    return {}
  }
}

export function collectConsultedSources(toolCalls) {
  const repos = new Set()
  const integrations = new Set()

  for (const call of toolCalls || []) {
    const name = call?.name
    if (!name) continue

    if (REPO_TOOLS.has(name)) {
      const args = parseArgs(call.arguments)
      if (args.repo && typeof args.repo === 'string') repos.add(args.repo)
      continue
    }

    const integration = TOOL_TO_INTEGRATION[name]
    if (integration) integrations.add(integration)
  }

  return { repos: [...repos], integrations: [...integrations] }
}

export function buildSourcesFooter(toolCalls) {
  const { repos, integrations } = collectConsultedSources(toolCalls)
  const parts = []
  for (const repo of repos) parts.push(`\`${repo}\``)
  for (const integration of integrations) parts.push(integration)
  if (parts.length === 0) return ''
  return `\n\n---\n_Sources consulted: ${parts.join(', ')}_`
}
