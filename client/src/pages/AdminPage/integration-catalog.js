export const INTEGRATION_CATALOG = [
  {
    path: 'github',
    label: 'GitHub',
    icon: 'github',
    category: 'Code',
    description: 'Explore repositories, review pull requests and open draft PRs.',
  },
  {
    path: 'google-drive',
    label: 'Google Drive',
    icon: 'google-drive',
    category: 'Docs',
    description: 'Search, browse and read Google Drive documents.',
  },
  {
    path: 'notion',
    label: 'Notion',
    icon: 'notion',
    category: 'Docs',
    description: 'Search and read Notion pages and data sources.',
  },
  {
    path: 'helpjuice',
    label: 'Helpjuice',
    icon: 'help-circle',
    category: 'Support',
    description: 'Search and read help center articles.',
  },
  {
    path: 'database',
    label: 'Database',
    icon: 'database',
    category: 'Data',
    description: 'Query and explore the connected PostgreSQL databases, read-only.',
  },
  {
    path: 'shopify',
    label: 'Shopify',
    icon: 'shopify',
    category: 'Commerce',
    description: 'Look up orders, products and webhooks, read-only.',
  },
  {
    path: 'sendcloud',
    label: 'Sendcloud',
    icon: 'sendcloud',
    category: 'Shipping',
    description: 'Track parcels, returns and shipping methods.',
  },
  {
    path: 'hubspot',
    label: 'HubSpot',
    icon: 'hubspot',
    category: 'CRM',
    description: 'Search and read CRM records, and write what you allow.',
  },
  {
    path: 'shortcut',
    label: 'Shortcut',
    icon: 'shortcut',
    category: 'Planning',
    description: 'Look up stories, epics and iterations.',
  },
  {
    path: 'figma',
    label: 'Figma',
    icon: 'figma',
    category: 'Design',
    description: 'Look at designs, render screenshots and read their comments.',
  },
  {
    path: 'sentry',
    label: 'Sentry',
    icon: 'sentry',
    category: 'Monitoring',
    description: 'Inspect production errors, issues and alerts.',
  },
  {
    path: 'betterstack',
    label: 'Better Stack',
    icon: 'betterstack',
    category: 'Monitoring',
    description: 'Search and query application logs.',
  },
  {
    path: 'aws',
    label: 'AWS',
    icon: 'aws',
    category: 'Infrastructure',
    description: 'Check CloudWatch alarms, ECS services and metrics, read-only.',
  },
  {
    path: 'slack',
    label: 'Slack',
    icon: 'slack',
    category: 'Messaging',
    description: 'Answer in Slack and read the public channels the bot is in.',
  },
  {
    path: 'web-search',
    label: 'Web search',
    icon: 'globe',
    category: 'Web',
    description: 'Search the web and read public pages, through Tavily or Firecrawl.',
  },
]

export function summarizeIntegrations(setupStatus) {
  if (!setupStatus) return null

  const missing = INTEGRATION_CATALOG.filter(integration => !setupStatus[integration.path])

  return {
    configured: INTEGRATION_CATALOG.length - missing.length,
    total: INTEGRATION_CATALOG.length,
    missing,
  }
}
