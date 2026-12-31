const TOOL_LABELS = {
  get_current_time: 'Checking the time',
  resolve_time_range: 'Resolving time range',
  convert_time: 'Converting time',
  list_repos: 'Listing repositories',
  get_directory_contents: 'Browsing directory',
  get_file_contents: 'Reading file',
  search_code: 'Searching code',
  find_files: 'Finding files',
  git_blame: 'Reading blame',
  git_log_file: 'Reading file history',
  list_merged_pull_requests: 'Listing merged pull requests',
  get_pull_request: 'Reading pull request',
  list_commits: 'Listing commits',
  get_commit: 'Reading commit',
  edit_file: 'Editing file',
  write_file: 'Writing file',
  delete_file: 'Deleting file',
  continue_pull_request: 'Continuing pull request',
  open_pull_request: 'Opening pull request',
  get_shortcut_story: 'Reading Shortcut story',
  get_shortcut_story_comments: 'Reading Shortcut comments',
  search_shortcut_stories: 'Searching Shortcut stories',
  list_shortcut_iterations: 'Listing iterations',
  get_shortcut_iteration_stories: 'Reading iteration stories',
  list_shortcut_epics: 'Listing epics',
  get_shortcut_epic: 'Reading Shortcut epic',
  list_shortcut_members: 'Listing Shortcut members',
  list_shortcut_teams: 'Listing Shortcut teams',
  get_my_shortcut_member: 'Checking your Shortcut member',
  create_shortcut_story: 'Creating Shortcut story',
  update_shortcut_story: 'Updating Shortcut story',
  add_shortcut_comment: 'Commenting on Shortcut story',
  search_notion_pages: 'Searching Notion',
  get_notion_page: 'Reading Notion page',
  search_drive_files: 'Searching Drive',
  get_drive_file: 'Reading Drive file',
  list_drive_files: 'Listing Drive files',
  search_granola_notes: 'Searching meeting notes',
  get_granola_note: 'Reading meeting note',
  search_gmail_messages: 'Searching email',
  get_gmail_thread: 'Reading email thread',
  read_gmail_attachment: 'Reading email attachment',
  create_gmail_draft: 'Saving Gmail draft',
  send_gmail_message: 'Sending email',
  send_gmail_draft: 'Sending Gmail draft',
  label_gmail_threads: 'Labeling email',
  archive_gmail_threads: 'Archiving or marking email as read',
  list_calendar_events: 'Reading calendar',
  query_calendar_free_busy: 'Checking availability',
  list_databases: 'Listing databases',
  list_database_schemas: 'Listing schemas',
  list_database_tables: 'Listing tables',
  describe_database_table: 'Describing table',
  query_database: 'Querying database',
  list_log_sources: 'Listing log sources',
  describe_log_source: 'Describing log source',
  search_logs: 'Searching logs',
  query_logs: 'Querying logs',
  get_sentry_issue: 'Reading Sentry issue',
  search_sentry_issues: 'Searching Sentry',
  list_sentry_alerts: 'Checking Sentry alerts',
  search_helpjuice_articles: 'Searching help center',
  get_helpjuice_article: 'Reading help article',
  web_search: 'Searching the web',
  read_web_pages: 'Reading web pages',
  crawl_website: 'Crawling website',
  get_shopify_order: 'Reading Shopify order',
  search_shopify_orders: 'Searching Shopify orders',
  get_shopify_product: 'Reading Shopify product',
  get_shopify_webhooks: 'Reading Shopify webhooks',
  shopify_graphql_query: 'Querying Shopify',
  get_figma_file: 'Reading Figma file',
  get_figma_node: 'Reading Figma layers',
  get_figma_screenshot: 'Rendering Figma design',
  list_figma_comments: 'Reading Figma comments',
  post_figma_comment: 'Commenting on Figma design',
  zendesk_get_ticket: 'Reading Zendesk ticket',
  zendesk_search_tickets: 'Searching Zendesk tickets',
  zendesk_list_views: 'Listing Zendesk views',
  zendesk_list_view_tickets: 'Listing Zendesk tickets',
  zendesk_post_internal_note: 'Posting Zendesk internal note',
  aws_list_accounts: 'Listing AWS accounts',
  aws_list_alarms: 'Checking AWS alarms',
  aws_list_ecs_clusters: 'Listing ECS clusters',
  aws_list_ecs_services: 'Checking ECS services',
  aws_get_ecs_service: 'Inspecting ECS service',
  aws_list_metrics: 'Listing CloudWatch metrics',
  aws_get_metric_data: 'Reading CloudWatch metric',
  sendcloud_list_accounts: 'Listing Sendcloud accounts',
  sendcloud_search_parcels: 'Searching Sendcloud parcels',
  sendcloud_get_parcel: 'Reading Sendcloud parcel',
  sendcloud_get_tracking: 'Tracking Sendcloud parcel',
  sendcloud_list_returns: 'Listing Sendcloud returns',
  sendcloud_get_return: 'Reading Sendcloud return',
  sendcloud_list_shipping_methods: 'Listing Sendcloud shipping methods',
  sendcloud_list_shipping_products: 'Listing Sendcloud shipping products',
  sendcloud_get_pickup: 'Reading Sendcloud pickup',
  sendcloud_search_service_points: 'Searching Sendcloud service points',
  sendcloud_get_service_point: 'Reading Sendcloud service point',
  sendcloud_validate_address: 'Validating address in Sendcloud',
  sendcloud_get_integration: 'Checking Sendcloud integration',
  search_hubspot_records: 'Searching HubSpot records',
  get_hubspot_record: 'Reading HubSpot record',
  get_hubspot_timeline: 'Reading HubSpot timeline',
  describe_hubspot_object: 'Describing HubSpot object',
  list_hubspot_owners: 'Listing HubSpot owners',
  list_hubspot_custom_objects: 'Listing HubSpot custom objects',
  list_hubspot_lists: 'Listing HubSpot lists',
  get_hubspot_list_members: 'Reading HubSpot list members',
  list_hubspot_conversations: 'Listing HubSpot conversations',
  get_hubspot_conversation: 'Reading HubSpot conversation',
  list_hubspot_campaigns: 'Listing HubSpot campaigns',
  get_hubspot_marketing_email: 'Reading HubSpot marketing email',
  hubspot_api_get: 'Calling the HubSpot API',
  create_hubspot_record: 'Creating HubSpot record',
  update_hubspot_record: 'Updating HubSpot record',
  associate_hubspot_records: 'Associating HubSpot records',
  archive_hubspot_record: 'Archiving HubSpot record',
  remove_hubspot_association: 'Removing HubSpot association',
  merge_hubspot_records: 'Merging HubSpot records',
  update_hubspot_list_membership: 'Updating HubSpot list members',
  reply_hubspot_conversation: 'Replying on HubSpot conversation',
  post_slack_message: 'Posting to Slack',
  render_artifact: 'Writing artifact',
  ask_bot: 'Asking another bot',
  list_bot_routines: "Listing another bot's routines",
  run_bot_routine: "Starting another bot's routine",
  load_skill: 'Using skill',
  save_skill: 'Saving skill',
  forget_skill: 'Forgetting skill',
}

const FALLBACK_LABEL = 'Working'
const SECOND_MS = 1000

export function describeToolCall({ tool, input, done, durationMs, parent }) {
  return {
    label: TOOL_LABELS[tool] || humanizeToolName(tool),
    detail: formatDetail(input),
    duration: formatDuration(durationMs),
    done: Boolean(done),
    nested: Boolean(parent),
  }
}

function humanizeToolName(tool) {
  const words = String(tool || '')
    .replace(/_/g, ' ')
    .trim()

  if (!words) return FALLBACK_LABEL

  return words.charAt(0).toUpperCase() + words.slice(1)
}

function formatDetail(input) {
  if (!input) return ''

  const { repo, path, database, skill } = input
  const query = typeof input.query === 'string' ? input.query : ''

  if (query) return repo ? `"${query}" in ${repo}` : `"${query}"`
  if (repo) return path ? `${repo}/${path}` : `${repo}/`

  return path || database || skill || ''
}

function formatDuration(durationMs) {
  if (!durationMs) return ''
  if (durationMs < SECOND_MS) return `${durationMs}ms`

  return `${(durationMs / SECOND_MS).toFixed(1)}s`
}
