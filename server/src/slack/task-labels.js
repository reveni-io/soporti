import { redactSecrets } from '../review/output-guard.js'

const MAX_DETAILS_LENGTH = 80

function describedTableNames({ tables }) {
  if (!Array.isArray(tables)) return ''

  return tables
    .map(entry => entry?.table)
    .filter(Boolean)
    .join(', ')
}

function redactedArgument(name) {
  return args => redactSecrets(String(args[name] ?? ''))
}

function readPageUrls({ urls }) {
  if (!Array.isArray(urls)) return ''

  return redactSecrets(urls.join(', '))
}

const TOOL_LABELS = {
  get_current_time: { label: 'Checking the time' },
  resolve_time_range: { label: 'Resolving time range' },
  convert_time: { label: 'Converting time', arg: 'time' },
  list_repos: { label: 'Listing repositories' },
  get_directory_contents: { label: 'Browsing directory', arg: 'path' },
  get_file_contents: { label: 'Reading file', arg: 'path' },
  search_code: { label: 'Searching code', arg: 'query' },
  find_files: { label: 'Finding files', arg: 'pattern' },
  git_log_file: { label: 'Reading file history', arg: 'path' },
  git_blame: { label: 'Blaming file', arg: 'path' },
  list_merged_pull_requests: { label: 'Listing merged pull requests' },
  get_pull_request: { label: 'Reading pull request', arg: 'number' },
  list_commits: { label: 'Listing commits', arg: 'path' },
  get_commit: { label: 'Reading commit', arg: 'sha' },
  edit_file: { label: 'Editing file', arg: 'path' },
  write_file: { label: 'Writing file', arg: 'path' },
  delete_file: { label: 'Deleting file', arg: 'path' },
  continue_pull_request: { label: 'Continuing pull request', arg: 'number' },
  open_pull_request: { label: 'Opening pull request', arg: 'title' },
  get_shortcut_story: { label: 'Reading Shortcut story', arg: 'id' },
  get_shortcut_story_comments: { label: 'Reading Shortcut comments', arg: 'id' },
  get_shortcut_epic: { label: 'Reading Shortcut epic', arg: 'id' },
  search_shortcut_stories: { label: 'Searching Shortcut', arg: 'query' },
  create_shortcut_story: { label: 'Creating Shortcut story', arg: 'name' },
  update_shortcut_story: { label: 'Updating Shortcut story', arg: 'storyId' },
  add_shortcut_comment: { label: 'Commenting on Shortcut story', arg: 'storyId' },
  search_notion_pages: { label: 'Searching Notion', arg: 'query' },
  get_notion_page: { label: 'Reading Notion page', arg: 'pageId' },
  search_drive_files: { label: 'Searching Google Drive', arg: 'query' },
  get_drive_file: { label: 'Reading Drive file', arg: 'fileId' },
  list_drive_files: { label: 'Listing Drive files' },
  list_databases: { label: 'Listing databases' },
  list_database_schemas: { label: 'Listing database schemas', arg: 'database' },
  list_database_tables: { label: 'Listing database tables', arg: 'schema' },
  describe_database_table: { label: 'Describing table', details: describedTableNames },
  query_database: { label: 'Querying the database', arg: 'database' },
  list_log_sources: { label: 'Listing log sources' },
  describe_log_source: { label: 'Describing log source', arg: 'source' },
  search_logs: { label: 'Searching logs', arg: 'query' },
  query_logs: { label: 'Querying logs' },
  aws_list_accounts: { label: 'Listing AWS accounts' },
  aws_list_alarms: { label: 'Checking AWS alarms', arg: 'account' },
  aws_list_ecs_clusters: { label: 'Listing ECS clusters', arg: 'account' },
  aws_list_ecs_services: { label: 'Checking ECS services', arg: 'cluster' },
  aws_get_ecs_service: { label: 'Inspecting ECS service', arg: 'service' },
  aws_list_metrics: { label: 'Listing CloudWatch metrics', arg: 'namespace' },
  aws_get_metric_data: { label: 'Reading CloudWatch metric', arg: 'metricName' },
  get_sentry_issue: { label: 'Reading Sentry issue', arg: 'issueId' },
  search_sentry_issues: { label: 'Searching Sentry', arg: 'query' },
  list_sentry_alerts: { label: 'Checking Sentry alerts', arg: 'query' },
  search_helpjuice_articles: { label: 'Searching Helpjuice', arg: 'query' },
  web_search: { label: 'Searching the web', details: redactedArgument('query') },
  read_web_pages: { label: 'Reading web pages', details: readPageUrls },
  crawl_website: { label: 'Crawling website', details: redactedArgument('url') },
  get_helpjuice_article: { label: 'Reading Helpjuice article', arg: 'articleId' },
  get_shopify_order: { label: 'Reading Shopify order', arg: 'orderId' },
  search_shopify_orders: { label: 'Searching Shopify orders', arg: 'query' },
  get_shopify_product: { label: 'Reading Shopify product', arg: 'productId' },
  get_shopify_webhooks: { label: 'Listing Shopify webhooks' },
  shopify_graphql_query: { label: 'Querying Shopify' },
  get_figma_file: { label: 'Reading Figma file', arg: 'file' },
  get_figma_node: { label: 'Reading Figma layers', arg: 'nodeId' },
  get_figma_screenshot: { label: 'Rendering Figma design', arg: 'nodeId' },
  list_figma_comments: { label: 'Reading Figma comments', arg: 'file' },
  post_figma_comment: { label: 'Commenting on Figma design', arg: 'nodeId' },
  zendesk_get_ticket: { label: 'Reading Zendesk ticket', arg: 'ticket' },
  zendesk_search_tickets: { label: 'Searching Zendesk tickets', arg: 'query' },
  zendesk_list_views: { label: 'Listing Zendesk views' },
  zendesk_list_view_tickets: { label: 'Listing Zendesk tickets', arg: 'viewId' },
  zendesk_post_internal_note: { label: 'Posting Zendesk internal note', arg: 'ticket' },
  sendcloud_list_accounts: { label: 'Listing Sendcloud accounts' },
  sendcloud_search_parcels: { label: 'Searching Sendcloud parcels', arg: 'orderNumber' },
  sendcloud_get_parcel: { label: 'Reading Sendcloud parcel', arg: 'parcelId' },
  sendcloud_get_tracking: { label: 'Tracking Sendcloud parcel', arg: 'trackingNumber' },
  sendcloud_list_returns: { label: 'Listing Sendcloud returns' },
  sendcloud_get_return: { label: 'Reading Sendcloud return', arg: 'returnId' },
  sendcloud_list_shipping_methods: { label: 'Listing Sendcloud shipping methods' },
  sendcloud_list_shipping_products: { label: 'Listing Sendcloud shipping products', arg: 'carrier' },
  sendcloud_get_pickup: { label: 'Reading Sendcloud pickup', arg: 'pickupId' },
  sendcloud_search_service_points: { label: 'Searching Sendcloud service points', arg: 'city' },
  sendcloud_get_service_point: { label: 'Reading Sendcloud service point', arg: 'servicePointId' },
  sendcloud_validate_address: { label: 'Validating address in Sendcloud', arg: 'city' },
  sendcloud_get_integration: { label: 'Checking Sendcloud integration', arg: 'integrationId' },
  search_hubspot_records: { label: 'Searching HubSpot records', arg: 'objectType' },
  get_hubspot_record: { label: 'Reading HubSpot record', arg: 'idOrUrl' },
  get_hubspot_timeline: { label: 'Reading HubSpot timeline', arg: 'idOrUrl' },
  describe_hubspot_object: { label: 'Describing HubSpot object', arg: 'objectType' },
  list_hubspot_owners: { label: 'Listing HubSpot owners' },
  list_hubspot_custom_objects: { label: 'Listing HubSpot custom objects' },
  list_hubspot_lists: { label: 'Listing HubSpot lists', arg: 'query' },
  get_hubspot_list_members: { label: 'Reading HubSpot list members', arg: 'listId' },
  list_hubspot_conversations: { label: 'Listing HubSpot conversations', arg: 'status' },
  get_hubspot_conversation: { label: 'Reading HubSpot conversation', arg: 'threadId' },
  list_hubspot_campaigns: { label: 'Listing HubSpot campaigns', arg: 'name' },
  get_hubspot_marketing_email: { label: 'Reading HubSpot marketing email', arg: 'emailId' },
  hubspot_api_get: { label: 'Calling the HubSpot API', arg: 'path' },
  create_hubspot_record: { label: 'Creating HubSpot record', arg: 'objectType' },
  update_hubspot_record: { label: 'Updating HubSpot record', arg: 'idOrUrl' },
  associate_hubspot_records: { label: 'Associating HubSpot records', arg: 'fromId' },
  archive_hubspot_record: { label: 'Archiving HubSpot record', arg: 'idOrUrl' },
  remove_hubspot_association: { label: 'Removing HubSpot association', arg: 'fromId' },
  merge_hubspot_records: { label: 'Merging HubSpot records', arg: 'primaryIdOrUrl' },
  update_hubspot_list_membership: { label: 'Updating HubSpot list members', arg: 'listId' },
  reply_hubspot_conversation: { label: 'Replying on HubSpot conversation', arg: 'threadId' },
  post_slack_message: { label: 'Posting to Slack', arg: 'channel' },
}

function parseArguments(rawArguments) {
  if (!rawArguments) return {}

  try {
    const parsed = JSON.parse(rawArguments)
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed
  } catch {
    return {}
  }
}

function truncate(value) {
  if (value.length <= MAX_DETAILS_LENGTH) return value

  return `${value.slice(0, MAX_DETAILS_LENGTH - 1)}…`
}

export function describeToolCall(name, rawArguments) {
  const entry = TOOL_LABELS[name]

  if (!entry) return { title: name }
  if (!entry.arg && !entry.details) return { title: entry.label }

  const args = parseArguments(rawArguments)
  const value = entry.details ? entry.details(args) : args[entry.arg]
  if (value === undefined || value === null || value === '') return { title: entry.label }

  return { title: entry.label, details: truncate(String(value)) }
}
