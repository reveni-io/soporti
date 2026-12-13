import { isConfigured as isLlmConfigured } from '../llm/model.js'
import { getGithubToken } from '../github/settings.js'
import { isDriveConfigured } from '../google-drive/settings.js'
import { isNotionConfigured } from '../notion/settings.js'
import { isHelpjuiceConfigured } from '../helpjuice/settings.js'
import { isPostgresConfigured } from '../postgres/settings.js'
import { isShopifyConfigured } from '../shopify/settings.js'
import { isSendcloudConfigured } from '../sendcloud/settings.js'
import { isHubspotConfigured } from '../hubspot/settings.js'
import { isShortcutConfigured } from '../shortcut/settings.js'
import { isFigmaConfigured } from '../figma/settings.js'
import { isSentryConfigured } from '../sentry/settings.js'
import { isBetterstackConfigured } from '../betterstack/settings.js'
import { isAwsConfigured } from '../aws/settings.js'
import { isSlackConfigured } from '../slack/settings.js'
import { isConfigured as isWebSearchConfigured } from '../web-search/client.js'
import { getLangfuseConfig, isLangfuseConfigured } from '../langfuse/settings.js'

const SETUP_CHECKS = {
  llm: isLlmConfigured,
  github: async () => Boolean(await getGithubToken()),
  'google-drive': isDriveConfigured,
  notion: isNotionConfigured,
  helpjuice: isHelpjuiceConfigured,
  database: isPostgresConfigured,
  shopify: isShopifyConfigured,
  sendcloud: isSendcloudConfigured,
  hubspot: isHubspotConfigured,
  shortcut: isShortcutConfigured,
  figma: isFigmaConfigured,
  sentry: isSentryConfigured,
  betterstack: isBetterstackConfigured,
  aws: isAwsConfigured,
  slack: isSlackConfigured,
  'web-search': isWebSearchConfigured,
  langfuse: async () => isLangfuseConfigured(await getLangfuseConfig()),
}

function readCheck(id, result) {
  if (result.status === 'fulfilled') return Boolean(result.value)

  console.error(`Failed to check whether ${id} is configured:`, result.reason)
  return false
}

export async function getSetupStatus() {
  const ids = Object.keys(SETUP_CHECKS)
  const results = await Promise.allSettled(ids.map(id => SETUP_CHECKS[id]()))

  return Object.fromEntries(ids.map((id, index) => [id, readCheck(id, results[index])]))
}
