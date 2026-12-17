import { and, eq, inArray } from 'drizzle-orm'
import { fileURLToPath } from 'node:url'
import { getDb, shutdown } from '../db/index.js'
import {
  appConfig,
  googleConnections,
  granolaCredentials,
  postgresConnections,
  sendcloudAccounts,
  zendeskConnections,
} from '../db/schema.js'
import { encryptSecret, isEncryptedSecret } from './secret-cipher.js'
import { AWS_SECRET_ACCESS_KEY_KEY } from '../aws/settings.js'
import { BETTERSTACK_API_TOKEN_KEY, BETTERSTACK_PASSWORD_KEY } from '../betterstack/settings.js'
import { FIGMA_TOKEN_KEY } from '../figma/settings.js'
import { GITHUB_TOKEN_KEY, GITHUB_WEBHOOK_SECRET_KEY } from '../github/settings.js'
import { GOOGLE_DRIVE_CREDENTIALS_KEY } from '../google-drive/settings.js'
import { GOOGLE_CLIENT_SECRET_KEY } from './google-settings.js'
import { HELPJUICE_API_KEY_KEY } from '../helpjuice/settings.js'
import { HUBSPOT_TOKEN_KEY } from '../hubspot/settings.js'
import { JEV_API_KEY_KEY } from '../jev/settings.js'
import { LANGFUSE_SECRET_KEY_KEY } from '../langfuse/settings.js'
import { ANTHROPIC_API_KEY_KEY, OPENAI_API_KEY_KEY, OPENROUTER_API_KEY_KEY } from '../llm/settings.js'
import { NOTION_TOKEN_KEY } from '../notion/settings.js'
import { VAPID_PRIVATE_KEY_KEY } from '../push/vapid.js'
import { SENTRY_AUTH_TOKEN_KEY } from '../sentry/settings.js'
import { SHOPIFY_TOKEN_AUTHORIZATION_KEY } from '../shopify/settings.js'
import { SHORTCUT_TOKEN_KEY } from '../shortcut/settings.js'
import { SLACK_APP_TOKEN_KEY, SLACK_BOT_TOKEN_KEY, SLACK_SIGNING_SECRET_KEY } from '../slack/settings.js'
import { listProviders } from '../web-search/registry.js'
import { apiKeyConfigKey } from '../web-search/settings.js'

const SECRET_CONFIG_KEYS = [
  OPENAI_API_KEY_KEY,
  ANTHROPIC_API_KEY_KEY,
  OPENROUTER_API_KEY_KEY,
  GITHUB_TOKEN_KEY,
  GITHUB_WEBHOOK_SECRET_KEY,
  SLACK_BOT_TOKEN_KEY,
  SLACK_APP_TOKEN_KEY,
  SLACK_SIGNING_SECRET_KEY,
  NOTION_TOKEN_KEY,
  SHORTCUT_TOKEN_KEY,
  FIGMA_TOKEN_KEY,
  SENTRY_AUTH_TOKEN_KEY,
  HUBSPOT_TOKEN_KEY,
  HELPJUICE_API_KEY_KEY,
  JEV_API_KEY_KEY,
  SHOPIFY_TOKEN_AUTHORIZATION_KEY,
  BETTERSTACK_API_TOKEN_KEY,
  BETTERSTACK_PASSWORD_KEY,
  LANGFUSE_SECRET_KEY_KEY,
  GOOGLE_CLIENT_SECRET_KEY,
  AWS_SECRET_ACCESS_KEY_KEY,
  GOOGLE_DRIVE_CREDENTIALS_KEY,
  VAPID_PRIVATE_KEY_KEY,
]

const TABLE_TARGETS = [
  {
    name: 'google_connections',
    table: googleConnections,
    keyColumn: googleConnections.userId,
    secretColumn: googleConnections.refreshToken,
    field: 'refreshToken',
  },
  {
    name: 'granola_credentials',
    table: granolaCredentials,
    keyColumn: granolaCredentials.userId,
    secretColumn: granolaCredentials.apiKey,
    field: 'apiKey',
  },
  {
    name: 'postgres_connections',
    table: postgresConnections,
    keyColumn: postgresConnections.id,
    secretColumn: postgresConnections.connectionString,
    field: 'connectionString',
  },
  {
    name: 'sendcloud_accounts',
    table: sendcloudAccounts,
    keyColumn: sendcloudAccounts.id,
    secretColumn: sendcloudAccounts.secretKey,
    field: 'secretKey',
  },
  {
    name: 'zendesk_connections',
    table: zendeskConnections,
    keyColumn: zendeskConnections.userId,
    secretColumn: zendeskConnections.apiToken,
    field: 'apiToken',
  },
]

function emptyStats() {
  return { migrated: 0, skipped: 0, conflicts: 0, failed: 0 }
}

function isPlainSecret(value) {
  return typeof value === 'string' && value.length > 0 && !isEncryptedSecret(value)
}

function secretConfigKeys() {
  const providerKeys = listProviders().map(provider => apiKeyConfigKey(provider.id))

  return [...SECRET_CONFIG_KEYS, ...providerKeys]
}

function encryptDriveCredentials(value) {
  if (!value || typeof value !== 'object' || !isPlainSecret(value.private_key)) return null

  return { ...value, private_key: encryptSecret(value.private_key) }
}

function encryptConfigValue(row) {
  if (row.key === GOOGLE_DRIVE_CREDENTIALS_KEY) return encryptDriveCredentials(row.value)

  return isPlainSecret(row.value) ? encryptSecret(row.value) : null
}

function recordUpdate(stats, updated) {
  if (updated) {
    stats.migrated += 1
    return
  }

  stats.conflicts += 1
}

async function updateConfigRow(row, next, stats) {
  try {
    const updated = await getDb()
      .update(appConfig)
      .set({ value: next, updatedAt: new Date() })
      .where(and(eq(appConfig.key, row.key), eq(appConfig.value, row.value)))
      .returning({ key: appConfig.key })

    recordUpdate(stats, updated.length > 0)
  } catch (err) {
    stats.failed += 1
    console.error(`Failed to encrypt app_config.${row.key}:`, err.code ?? err.name)
  }
}

async function migrateConfigRows() {
  const stats = emptyStats()
  const rows = await getDb()
    .select({ key: appConfig.key, value: appConfig.value })
    .from(appConfig)
    .where(inArray(appConfig.key, secretConfigKeys()))

  for (const row of rows) {
    const next = encryptConfigValue(row)
    if (next === null) {
      stats.skipped += 1
      continue
    }

    await updateConfigRow(row, next, stats)
  }

  return stats
}

async function updateSecretRow(target, row, stats) {
  try {
    const updated = await getDb()
      .update(target.table)
      .set({ [target.field]: encryptSecret(row.secret), updatedAt: new Date() })
      .where(and(eq(target.keyColumn, row.id), eq(target.secretColumn, row.secret)))
      .returning({ key: target.keyColumn })

    recordUpdate(stats, updated.length > 0)
  } catch (err) {
    stats.failed += 1
    console.error(`Failed to encrypt ${target.name} row ${row.id}:`, err.code ?? err.name)
  }
}

async function migrateColumn(target) {
  const stats = emptyStats()
  const rows = await getDb().select({ id: target.keyColumn, secret: target.secretColumn }).from(target.table)

  for (const row of rows) {
    if (!isPlainSecret(row.secret)) {
      stats.skipped += 1
      continue
    }

    await updateSecretRow(target, row, stats)
  }

  return stats
}

function logSummary(summary) {
  for (const [name, stats] of Object.entries(summary)) {
    console.log(
      `[secrets] ${name}: migrated=${stats.migrated} skipped=${stats.skipped} conflicts=${stats.conflicts} failed=${stats.failed}`
    )
  }
}

function hasUnfinished(summary) {
  return Object.values(summary).some(stats => stats.failed > 0 || stats.conflicts > 0)
}

export async function encryptStoredSecrets() {
  const summary = { app_config: await migrateConfigRows() }

  for (const target of TABLE_TARGETS) {
    summary[target.name] = await migrateColumn(target)
  }

  logSummary(summary)
  return summary
}

export async function runCli() {
  try {
    const summary = await encryptStoredSecrets()
    if (hasUnfinished(summary)) process.exitCode = 1
  } catch (err) {
    console.error('[secrets] Failed to encrypt stored secrets:', err.code ?? err.name)
    process.exitCode = 1
  } finally {
    await shutdown()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) runCli()
