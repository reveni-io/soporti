import { describe, it, expect } from 'vitest'

import { describeToolCall } from './task-labels.js'
import { INTEGRATION_TOOL_NAMES } from '../agent/sources.js'

describe('describeToolCall', () => {
  it('returns a human label and the relevant argument', () => {
    expect(describeToolCall('get_file_contents', JSON.stringify({ repo: 'org/repo', path: 'src/auth.js' }))).toEqual({
      title: 'Reading file',
      details: 'src/auth.js',
    })
  })

  it('labels the time tools', () => {
    expect(describeToolCall('get_current_time', '{}')).toEqual({ title: 'Checking the time' })
    expect(describeToolCall('resolve_time_range', JSON.stringify({ range: 'last', unit: 'hour' }))).toEqual({
      title: 'Resolving time range',
    })
    expect(describeToolCall('convert_time', JSON.stringify({ time: '2026-10-16 09:30' }))).toEqual({
      title: 'Converting time',
      details: '2026-10-16 09:30',
    })
  })

  it('labels the AWS tools with what they look at', () => {
    expect(describeToolCall('aws_get_ecs_service', JSON.stringify({ service: 'prod-backend' }))).toEqual({
      title: 'Inspecting ECS service',
      details: 'prod-backend',
    })
    expect(describeToolCall('aws_list_alarms', '{}')).toEqual({ title: 'Checking AWS alarms' })
    expect(describeToolCall('aws_get_metric_data', JSON.stringify({ metricName: 'CPUUtilization' }))).toEqual({
      title: 'Reading CloudWatch metric',
      details: 'CPUUtilization',
    })
  })

  it('labels the Sendcloud tools with the number they look up', () => {
    expect(describeToolCall('sendcloud_get_tracking', JSON.stringify({ trackingNumber: 'JVGL0612345' }))).toEqual({
      title: 'Tracking Sendcloud parcel',
      details: 'JVGL0612345',
    })
    expect(describeToolCall('sendcloud_list_returns', '{}')).toEqual({ title: 'Listing Sendcloud returns' })
    expect(describeToolCall('sendcloud_get_pickup', JSON.stringify({ pickupId: '770001' }))).toEqual({
      title: 'Reading Sendcloud pickup',
      details: '770001',
    })
  })

  it('labels the HubSpot tools with the object type or the id they work on', () => {
    expect(describeToolCall('search_hubspot_records', JSON.stringify({ objectType: 'deals', query: 'acme' }))).toEqual({
      title: 'Searching HubSpot records',
      details: 'deals',
    })
    expect(describeToolCall('get_hubspot_record', JSON.stringify({ objectType: 'contacts', idOrUrl: '501' }))).toEqual({
      title: 'Reading HubSpot record',
      details: '501',
    })
    expect(
      describeToolCall('merge_hubspot_records', JSON.stringify({ primaryIdOrUrl: '7', mergedIdOrUrl: '8' }))
    ).toEqual({ title: 'Merging HubSpot records', details: '7' })
    expect(describeToolCall('reply_hubspot_conversation', JSON.stringify({ threadId: '9001', text: 'Hi' }))).toEqual({
      title: 'Replying on HubSpot conversation',
      details: '9001',
    })
    expect(describeToolCall('list_hubspot_owners', JSON.stringify({ email: 'ana@example.com' }))).toEqual({
      title: 'Listing HubSpot owners',
    })
  })

  it('labels the GitHub change feed tools with the PR, commit or path they read', () => {
    expect(describeToolCall('list_merged_pull_requests', JSON.stringify({ repo: 'org/app' }))).toEqual({
      title: 'Listing merged pull requests',
    })
    expect(describeToolCall('get_pull_request', JSON.stringify({ repo: 'org/app', number: 7 }))).toEqual({
      title: 'Reading pull request',
      details: '7',
    })
    expect(describeToolCall('list_commits', JSON.stringify({ repo: 'org/app', path: 'apps/api' }))).toEqual({
      title: 'Listing commits',
      details: 'apps/api',
    })
    expect(describeToolCall('get_commit', JSON.stringify({ repo: 'org/app', sha: '82bc5c4' }))).toEqual({
      title: 'Reading commit',
      details: '82bc5c4',
    })
  })

  it('labels the code change tools with the file, the pull request number or its title', () => {
    expect(
      describeToolCall('edit_file', JSON.stringify({ repo: 'org/app', path: 'src/cart.js', oldText: 'a' }))
    ).toEqual({
      title: 'Editing file',
      details: 'src/cart.js',
    })
    expect(
      describeToolCall('write_file', JSON.stringify({ repo: 'org/app', path: 'src/new.js', content: 'x' }))
    ).toEqual({
      title: 'Writing file',
      details: 'src/new.js',
    })
    expect(describeToolCall('delete_file', JSON.stringify({ repo: 'org/app', path: 'src/old.js' }))).toEqual({
      title: 'Deleting file',
      details: 'src/old.js',
    })
    expect(describeToolCall('continue_pull_request', JSON.stringify({ repo: 'org/app', number: 42 }))).toEqual({
      title: 'Continuing pull request',
      details: '42',
    })
    expect(
      describeToolCall(
        'open_pull_request',
        JSON.stringify({ repo: 'org/app', title: 'fix(api): empty carts', body: 'b' })
      )
    ).toEqual({ title: 'Opening pull request', details: 'fix(api): empty carts' })
  })

  it('has a step label for every HubSpot tool', () => {
    for (const name of INTEGRATION_TOOL_NAMES.hubspot) {
      expect(describeToolCall(name, '{}').title).not.toBe(name)
    }
  })

  it('picks the argument configured for each tool', () => {
    expect(describeToolCall('search_notion_pages', JSON.stringify({ query: 'refund policy' }))).toEqual({
      title: 'Searching Notion',
      details: 'refund policy',
    })
    expect(describeToolCall('list_databases', '{}')).toEqual({ title: 'Listing databases' })
    expect(describeToolCall('query_database', JSON.stringify({ database: 'billing', sql: 'SELECT 1' }))).toEqual({
      title: 'Querying the database',
      details: 'billing',
    })
    expect(
      describeToolCall(
        'describe_database_table',
        JSON.stringify({
          tables: [
            { schema: 'public', table: 'orders' },
            { schema: 'public', table: 'customers' },
          ],
        })
      )
    ).toEqual({ title: 'Describing table', details: 'orders, customers' })
    expect(describeToolCall('describe_database_table', JSON.stringify({ tables: [] }))).toEqual({
      title: 'Describing table',
    })
    expect(describeToolCall('describe_database_table', JSON.stringify({ tables: 'orders' }))).toEqual({
      title: 'Describing table',
    })
    expect(
      describeToolCall('get_figma_screenshot', JSON.stringify({ file: 'https://figma.com/design/k', nodeId: '1:2' }))
    ).toEqual({
      title: 'Rendering Figma design',
      details: '1:2',
    })
    expect(describeToolCall('zendesk_post_internal_note', JSON.stringify({ ticket: '123', body: 'Draft' }))).toEqual({
      title: 'Posting Zendesk internal note',
      details: '123',
    })
    expect(describeToolCall('post_slack_message', JSON.stringify({ channel: '#support', text: 'Digest' }))).toEqual({
      title: 'Posting to Slack',
      details: '#support',
    })
  })

  it('omits details for tools whose arguments should not be shown', () => {
    expect(describeToolCall('query_database', JSON.stringify({ sql: 'SELECT secret FROM users' }))).toEqual({
      title: 'Querying the database',
    })
    expect(describeToolCall('query_database', JSON.stringify({ database: null, sql: 'SELECT 1' }))).toEqual({
      title: 'Querying the database',
    })
    expect(describeToolCall('shopify_graphql_query', JSON.stringify({ query: '{ orders { id } }' }))).toEqual({
      title: 'Querying Shopify',
    })
  })

  it('labels the web search tools with what they search or read', () => {
    expect(describeToolCall('web_search', JSON.stringify({ query: 'sendcloud outage' }))).toEqual({
      title: 'Searching the web',
      details: 'sendcloud outage',
    })
    expect(
      describeToolCall('read_web_pages', JSON.stringify({ urls: ['https://a.example.com', 'https://b.example.com'] }))
    ).toEqual({ title: 'Reading web pages', details: 'https://a.example.com, https://b.example.com' })
    expect(describeToolCall('read_web_pages', JSON.stringify({ urls: 'https://a.example.com' }))).toEqual({
      title: 'Reading web pages',
    })
    expect(describeToolCall('crawl_website', JSON.stringify({ url: 'https://docs.example.com' }))).toEqual({
      title: 'Crawling website',
      details: 'https://docs.example.com',
    })
  })

  it('redacts credentials and tokens from the details posted to Slack', () => {
    expect(
      describeToolCall('read_web_pages', JSON.stringify({ urls: ['https://admin:hunter2@status.example.com/'] }))
    ).toEqual({ title: 'Reading web pages', details: 'https://[redacted]@status.example.com/' })
    expect(
      describeToolCall('web_search', JSON.stringify({ query: 'why ghp_abcdefghijklmnopqrstuvwxyz0123 fails' }))
    ).toEqual({ title: 'Searching the web', details: 'why [redacted] fails' })
  })

  it('falls back to the raw tool name when the tool is unknown', () => {
    expect(describeToolCall('some_new_tool', '{}')).toEqual({ title: 'some_new_tool' })
  })

  it('omits details when the argument is missing, empty or unparseable', () => {
    expect(describeToolCall('search_code', JSON.stringify({ repo: 'org/repo' }))).toEqual({ title: 'Searching code' })
    expect(describeToolCall('search_code', JSON.stringify({ query: '' }))).toEqual({ title: 'Searching code' })
    expect(describeToolCall('search_code', 'not json')).toEqual({ title: 'Searching code' })
    expect(describeToolCall('search_code', undefined)).toEqual({ title: 'Searching code' })
  })

  it('stringifies non-string arguments', () => {
    expect(describeToolCall('get_shortcut_story', JSON.stringify({ id: 1234 }))).toEqual({
      title: 'Reading Shortcut story',
      details: '1234',
    })
  })

  it('truncates details longer than the limit', () => {
    const result = describeToolCall('search_code', JSON.stringify({ query: 'x'.repeat(120) }))

    expect(result.details).toHaveLength(80)
    expect(result.details.endsWith('…')).toBe(true)
  })
})
