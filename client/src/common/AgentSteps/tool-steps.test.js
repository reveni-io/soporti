import { describe, it, expect } from 'vitest'
import { describeToolCall } from './tool-steps.js'

describe('describeToolCall', () => {
  it('labels a known tool', () => {
    expect(describeToolCall({ tool: 'search_sentry_issues', input: {} }).label).toBe('Searching Sentry')
  })

  it('labels the time tools', () => {
    expect(describeToolCall({ tool: 'get_current_time', input: {} }).label).toBe('Checking the time')
    expect(describeToolCall({ tool: 'resolve_time_range', input: {} }).label).toBe('Resolving time range')
    expect(describeToolCall({ tool: 'convert_time', input: {} }).label).toBe('Converting time')
  })

  it('labels the Figma tools', () => {
    expect(describeToolCall({ tool: 'get_figma_screenshot', input: {} }).label).toBe('Rendering Figma design')
    expect(describeToolCall({ tool: 'post_figma_comment', input: {} }).label).toBe('Commenting on Figma design')
    expect(describeToolCall({ tool: 'zendesk_post_internal_note', input: {} }).label).toBe(
      'Posting Zendesk internal note'
    )
  })

  it('labels the Gmail and Calendar tools', () => {
    expect(describeToolCall({ tool: 'search_gmail_messages', input: {} }).label).toBe('Searching email')
    expect(describeToolCall({ tool: 'get_gmail_thread', input: {} }).label).toBe('Reading email thread')
    expect(describeToolCall({ tool: 'read_gmail_attachment', input: {} }).label).toBe('Reading email attachment')
    expect(describeToolCall({ tool: 'create_gmail_draft', input: {} }).label).toBe('Saving Gmail draft')
    expect(describeToolCall({ tool: 'send_gmail_message', input: {} }).label).toBe('Sending email')
    expect(describeToolCall({ tool: 'send_gmail_draft', input: {} }).label).toBe('Sending Gmail draft')
    expect(describeToolCall({ tool: 'label_gmail_threads', input: {} }).label).toBe('Labeling email')
    expect(describeToolCall({ tool: 'archive_gmail_threads', input: {} }).label).toBe(
      'Archiving or marking email as read'
    )
    expect(describeToolCall({ tool: 'list_calendar_events', input: {} }).label).toBe('Reading calendar')
    expect(describeToolCall({ tool: 'query_calendar_free_busy', input: {} }).label).toBe('Checking availability')
  })

  it('shows the Gmail search query as the detail', () => {
    const step = describeToolCall({ tool: 'search_gmail_messages', input: { query: 'from:acme.com newer_than:7d' } })

    expect(step.detail).toBe('"from:acme.com newer_than:7d"')
  })

  it('labels a request to another bot', () => {
    expect(describeToolCall({ tool: 'ask_bot', input: { botId: 4, message: 'Check the refund' } }).label).toBe(
      'Asking another bot'
    )
  })

  it('labels listing and starting the routines of another bot', () => {
    expect(describeToolCall({ tool: 'list_bot_routines', input: { botId: 4 } }).label).toBe(
      "Listing another bot's routines"
    )
    expect(describeToolCall({ tool: 'run_bot_routine', input: { botId: 4, routineId: 9 } }).label).toBe(
      "Starting another bot's routine"
    )
  })

  it('labels the skill tools of a bot and shows the skill it uses as the detail', () => {
    expect(describeToolCall({ tool: 'load_skill', input: { skill: 'disputes-summary' } })).toMatchObject({
      label: 'Using skill',
      detail: 'disputes-summary',
    })
    expect(describeToolCall({ tool: 'save_skill', input: {} }).label).toBe('Saving skill')
    expect(describeToolCall({ tool: 'forget_skill', input: { skill: 'old-format' } })).toMatchObject({
      label: 'Forgetting skill',
      detail: 'old-format',
    })
  })

  it('labels the AWS tools', () => {
    expect(describeToolCall({ tool: 'aws_list_alarms', input: {} }).label).toBe('Checking AWS alarms')
    expect(describeToolCall({ tool: 'aws_get_ecs_service', input: { service: 'api' } }).label).toBe(
      'Inspecting ECS service'
    )
    expect(describeToolCall({ tool: 'aws_get_metric_data', input: {} }).label).toBe('Reading CloudWatch metric')
  })

  it('labels the Sendcloud tools', () => {
    expect(describeToolCall({ tool: 'sendcloud_get_tracking', input: {} }).label).toBe('Tracking Sendcloud parcel')
    expect(describeToolCall({ tool: 'sendcloud_list_returns', input: {} }).label).toBe('Listing Sendcloud returns')
    expect(describeToolCall({ tool: 'sendcloud_validate_address', input: {} }).label).toBe(
      'Validating address in Sendcloud'
    )
  })

  it('labels the HubSpot tools', () => {
    expect(describeToolCall({ tool: 'search_hubspot_records', input: {} }).label).toBe('Searching HubSpot records')
    expect(describeToolCall({ tool: 'merge_hubspot_records', input: {} }).label).toBe('Merging HubSpot records')
    expect(describeToolCall({ tool: 'reply_hubspot_conversation', input: {} }).label).toBe(
      'Replying on HubSpot conversation'
    )
  })

  it('shows the path of a HubSpot API call instead of its query parameters', () => {
    const step = describeToolCall({
      tool: 'hubspot_api_get',
      input: { path: '/crm/pipelines/2026-03/deals', query: [{ name: 'limit', value: '10' }] },
    })

    expect(step.label).toBe('Calling the HubSpot API')
    expect(step.detail).toBe('/crm/pipelines/2026-03/deals')
  })

  it('labels the GitHub change feed tools', () => {
    expect(describeToolCall({ tool: 'list_merged_pull_requests', input: {} }).label).toBe(
      'Listing merged pull requests'
    )
    expect(describeToolCall({ tool: 'get_pull_request', input: {} }).label).toBe('Reading pull request')
    expect(describeToolCall({ tool: 'list_commits', input: {} }).label).toBe('Listing commits')
    expect(describeToolCall({ tool: 'get_commit', input: {} }).label).toBe('Reading commit')
  })

  it('labels the code change tools', () => {
    expect(describeToolCall({ tool: 'edit_file', input: {} }).label).toBe('Editing file')
    expect(describeToolCall({ tool: 'write_file', input: {} }).label).toBe('Writing file')
    expect(describeToolCall({ tool: 'delete_file', input: {} }).label).toBe('Deleting file')
    expect(describeToolCall({ tool: 'continue_pull_request', input: {} }).label).toBe('Continuing pull request')
    expect(describeToolCall({ tool: 'open_pull_request', input: {} }).label).toBe('Opening pull request')
  })

  it('shows the repository and the file an edit touches as the detail', () => {
    const step = describeToolCall({ tool: 'edit_file', input: { repo: 'org/app', path: 'src/cart.js', oldText: 'a' } })

    expect(step.detail).toBe('org/app/src/cart.js')
  })

  it('labels the Slack posting tool', () => {
    expect(describeToolCall({ tool: 'post_slack_message', input: {} }).label).toBe('Posting to Slack')
  })

  it('humanizes an unknown tool name', () => {
    expect(describeToolCall({ tool: 'inspect_widget_state', input: {} }).label).toBe('Inspect widget state')
  })

  it('falls back to a generic label without a tool name', () => {
    expect(describeToolCall({ tool: undefined, input: {} }).label).toBe('Working')
  })

  it('formats a repository path', () => {
    expect(
      describeToolCall({ tool: 'get_file_contents', input: { repo: 'org/app', path: 'src/index.js' } }).detail
    ).toBe('org/app/src/index.js')
  })

  it('formats a repository without a path', () => {
    expect(describeToolCall({ tool: 'get_directory_contents', input: { repo: 'org/app' } }).detail).toBe('org/app/')
  })

  it('formats a query scoped to a repository', () => {
    expect(describeToolCall({ tool: 'search_code', input: { repo: 'org/app', query: 'refund' } }).detail).toBe(
      '"refund" in org/app'
    )
  })

  it('formats a query without a repository', () => {
    expect(describeToolCall({ tool: 'search_logs', input: { query: 'timeout' } }).detail).toBe('"timeout"')
  })

  it('labels the database tools and shows the database as the detail', () => {
    expect(describeToolCall({ tool: 'list_databases', input: {} }).label).toBe('Listing databases')
    expect(describeToolCall({ tool: 'query_database', input: { database: 'billing', sql: 'SELECT 1' } })).toMatchObject(
      {
        label: 'Querying database',
        detail: 'billing',
      }
    )
    expect(describeToolCall({ tool: 'query_database', input: { database: null, sql: 'SELECT 1' } }).detail).toBe('')
  })

  it('formats a bare path', () => {
    expect(describeToolCall({ tool: 'get_drive_file', input: { path: 'Docs/spec' } }).detail).toBe('Docs/spec')
  })

  it('leaves the detail empty without an input', () => {
    expect(describeToolCall({ tool: 'list_repos', input: null }).detail).toBe('')
  })

  it('formats a sub-second duration in milliseconds', () => {
    expect(describeToolCall({ tool: 'list_repos', durationMs: 840 }).duration).toBe('840ms')
  })

  it('formats a longer duration in seconds', () => {
    expect(describeToolCall({ tool: 'list_repos', durationMs: 1240 }).duration).toBe('1.2s')
  })

  it('leaves the duration empty while the tool runs', () => {
    expect(describeToolCall({ tool: 'list_repos' }).duration).toBe('')
  })

  it('reports whether the call finished', () => {
    expect(describeToolCall({ tool: 'list_repos', done: true }).done).toBe(true)
    expect(describeToolCall({ tool: 'list_repos' }).done).toBe(false)
  })
})

describe('describeToolCall nesting', () => {
  it('marks a step a specialist ran as nested', () => {
    expect(describeToolCall({ tool: 'search_code', parent: 'ask_code_reviewer' }).nested).toBe(true)
  })

  it('leaves a step the main agent ran flat', () => {
    expect(describeToolCall({ tool: 'search_code' }).nested).toBe(false)
    expect(describeToolCall({ tool: 'search_code', parent: null }).nested).toBe(false)
  })
})
