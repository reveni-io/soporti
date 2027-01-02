import AdminAuthentication from './AdminAuthentication/AdminAuthentication.jsx'
import AdminAws from './AdminAws/AdminAws.jsx'
import AdminBetterstack from './AdminBetterstack/AdminBetterstack.jsx'
import AdminDatabase from './AdminDatabase/AdminDatabase.jsx'
import AdminFigma from './AdminFigma/AdminFigma.jsx'
import AdminFlowTemplates from './AdminFlowTemplates/AdminFlowTemplates.jsx'
import AdminGithub from './AdminGithub/AdminGithub.jsx'
import AdminGoogleDrive from './AdminGoogleDrive/AdminGoogleDrive.jsx'
import AdminGuards from './AdminGuards/AdminGuards.jsx'
import AdminHelpjuice from './AdminHelpjuice/AdminHelpjuice.jsx'
import AdminHubspot from './AdminHubspot/AdminHubspot.jsx'
import AdminIntegrations from './AdminIntegrations/AdminIntegrations.jsx'
import AdminLangfuse from './AdminLangfuse/AdminLangfuse.jsx'
import AdminLlm from './AdminLlm/AdminLlm.jsx'
import AdminNotion from './AdminNotion/AdminNotion.jsx'
import AdminReviews from './AdminReviews/AdminReviews.jsx'
import PullRequestPage from './AdminReviews/PullRequestPage/PullRequestPage.jsx'
import ReviewPage from './AdminReviews/ReviewPage/ReviewPage.jsx'
import AdminSendcloud from './AdminSendcloud/AdminSendcloud.jsx'
import AdminSentry from './AdminSentry/AdminSentry.jsx'
import AdminShopify from './AdminShopify/AdminShopify.jsx'
import AdminShortcut from './AdminShortcut/AdminShortcut.jsx'
import AdminSlack from './AdminSlack/AdminSlack.jsx'
import AdminStats from './AdminStats/AdminStats.jsx'
import AdminSubagents from './AdminSubagents/AdminSubagents.jsx'
import AdminUsers from './AdminUsers/AdminUsers.jsx'
import AdminVideo from './AdminVideo/AdminVideo.jsx'
import AdminVoice from './AdminVoice/AdminVoice.jsx'
import AdminWebSearch from './AdminWebSearch/AdminWebSearch.jsx'
import AdminWrapped from './AdminWrapped/AdminWrapped.jsx'
import { INTEGRATION_CATALOG } from './integration-catalog.js'
import { ROUTES } from '../../router/constants.js'

const INTEGRATION_COMPONENTS = {
  github: AdminGithub,
  'google-drive': AdminGoogleDrive,
  notion: AdminNotion,
  helpjuice: AdminHelpjuice,
  database: AdminDatabase,
  shopify: AdminShopify,
  sendcloud: AdminSendcloud,
  hubspot: AdminHubspot,
  shortcut: AdminShortcut,
  figma: AdminFigma,
  sentry: AdminSentry,
  betterstack: AdminBetterstack,
  aws: AdminAws,
  slack: AdminSlack,
  'web-search': AdminWebSearch,
}

export const DASHBOARD_SECTION = {
  path: 'stats',
  label: 'Dashboard',
  icon: 'layout',
  description: 'How Soporti is being used, and what still needs setting up.',
  Component: AdminStats,
}

export const REVIEWS_SECTION = {
  path: 'reviews',
  label: 'PR reviews',
  icon: 'pull-request',
  description: 'Every pull request Soporti reviews, what it is reviewing right now and what waits its turn.',
  Component: AdminReviews,
  subpages: [
    { route: ROUTES.ADMIN_REVIEW, Component: ReviewPage, label: 'Review' },
    { route: ROUTES.ADMIN_PULL_REQUEST, Component: PullRequestPage, label: 'Pull request' },
  ],
}

export const INTEGRATIONS_SECTION = {
  path: 'integrations',
  label: 'Integrations',
  icon: 'plug',
  description: 'The tools the assistant can reach. Credentials live in the database and are never shown again.',
  Component: AdminIntegrations,
}

export const SECTION_GROUPS = [
  {
    id: 'workspace',
    label: 'Workspace',
    sections: [
      { path: 'users', label: 'Users', icon: 'users', Component: AdminUsers },
      { path: 'authentication', label: 'Authentication', icon: 'shield', Component: AdminAuthentication },
      { path: 'wrapped', label: 'Wrapped', icon: 'spark', Component: AdminWrapped },
    ],
  },
  {
    id: 'assistant',
    label: 'Assistant',
    sections: [
      { path: 'llm', label: 'LLM', icon: 'spark', Component: AdminLlm },
      { path: 'subagents', label: 'Subagents', icon: 'subagents', Component: AdminSubagents },
      { path: 'video', label: 'Video', icon: 'video', Component: AdminVideo },
      { path: 'voice', label: 'Voice', icon: 'audio-lines', Component: AdminVoice },
      { path: 'guards', label: 'Guards', icon: 'bot', Component: AdminGuards },
      { path: 'flow-templates', label: 'Flow templates', icon: 'subagents', Component: AdminFlowTemplates },
    ],
  },
  {
    id: 'observability',
    label: 'Observability',
    sections: [{ path: 'langfuse', label: 'Langfuse', icon: 'clock', Component: AdminLangfuse }],
  },
]

const INTEGRATION_SECTIONS = INTEGRATION_CATALOG.map(integration => ({
  ...integration,
  Component: INTEGRATION_COMPONENTS[integration.path],
}))

export const SECTIONS = [
  DASHBOARD_SECTION,
  REVIEWS_SECTION,
  INTEGRATIONS_SECTION,
  ...SECTION_GROUPS.flatMap(group => group.sections),
  ...INTEGRATION_SECTIONS,
]
