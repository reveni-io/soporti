import dotenv from 'dotenv'
import { isIP } from 'node:net'
import { availableParallelism } from 'os'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: resolve(__dirname, '../../.env'), quiet: true })

function required(name) {
  const value = process.env[name]
  if (!value) {
    console.error(`Missing required environment variable: ${name}`)
    console.error(`Copy .env.example to .env and fill in the values.`)
    process.exit(1)
  }
  return value
}

function parseCsvList(value) {
  if (!value) return []
  return value
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
}

function defaultRenderWorkers() {
  return Math.max(1, Math.min(4, availableParallelism() - 1))
}

function normalizeBaseUrl(value) {
  return value.replace(/\/+$/, '')
}

function passkeyOrigin() {
  const value = process.env.PUBLIC_URL || (process.env.NODE_ENV === 'production' ? null : 'http://localhost:5173')
  if (!URL.canParse(value)) return null

  const url = new URL(value)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) return null
  if (
    url.username ||
    url.password ||
    isIP(url.hostname) ||
    url.hostname.startsWith('[') ||
    url.hostname.includes('*')
  ) {
    return null
  }

  return url.origin
}

const port = parseInt(process.env.PORT || '3001', 10)

const config = {
  port,

  publicUrl: normalizeBaseUrl(process.env.PUBLIC_URL || `http://localhost:${port}`),

  documents: {
    parseConcurrency:
      parseInt(process.env.DOCUMENT_PARSE_CONCURRENCY || process.env.GOOGLE_DRIVE_PARSE_CONCURRENCY || '2', 10) || 2,
    parseTimeoutMs: parseInt(process.env.DOCUMENT_PARSE_TIMEOUT_MS || '60000', 10) || 60000,
    imageRetentionDays: parseInt(process.env.CHAT_IMAGE_RETENTION_DAYS || '30', 10) || 30,
  },

  google: {
    drive: {
      maxBytes: parseInt(process.env.GOOGLE_DRIVE_MAX_BYTES || String(25 * 1024 * 1024), 10) || 25 * 1024 * 1024,
      maxChars: parseInt(process.env.GOOGLE_DRIVE_MAX_CHARS || '50000', 10) || 50000,
      downloadTimeoutMs: parseInt(process.env.GOOGLE_DRIVE_DOWNLOAD_TIMEOUT_MS || '60000', 10) || 60000,
    },
  },

  jwt: {
    secret: required('JWT_SECRET'),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  security: {
    corsOrigins: parseCsvList(process.env.CORS_ORIGIN),
    trustProxy: process.env.TRUST_PROXY ?? '1',
    passkeyOrigin: passkeyOrigin(),
  },

  database: {
    url: required('DATABASE_URL'),
  },

  autoDiagnose: {
    enabled: Boolean(process.env.SLACK_AUTODIAGNOSE_LIST_ID),
    listId: process.env.SLACK_AUTODIAGNOSE_LIST_ID || '',
    columnId: process.env.SLACK_AUTODIAGNOSE_COLUMN_ID || '',
    columnName: process.env.SLACK_AUTODIAGNOSE_COLUMN_NAME || 'Diagnosis',
    profile: process.env.SLACK_AUTODIAGNOSE_PROFILE || 'tech',
    pollIntervalMs: parseInt(process.env.SLACK_AUTODIAGNOSE_POLL_MS || '60000', 10) || 60000,
    maxItemsPerPoll: parseInt(process.env.SLACK_AUTODIAGNOSE_MAX_ITEMS || '5', 10) || 5,
    skipArchived: process.env.SLACK_AUTODIAGNOSE_SKIP_ARCHIVED !== 'false',
    skipBefore: process.env.SLACK_AUTODIAGNOSE_SKIP_BEFORE || '',
    maxAttachmentBytes:
      parseInt(process.env.SLACK_AUTODIAGNOSE_MAX_ATTACHMENT_BYTES || String(5 * 1024 * 1024), 10) || 5 * 1024 * 1024,
  },

  agent: {
    maxIterations: parseInt(process.env.AGENT_MAX_ITERATIONS || '20', 10),
  },

  repoPool: {
    maxSize: parseInt(process.env.REPO_POOL_MAX_SIZE || '20', 10),
    ttlMs: parseInt(process.env.REPO_POOL_TTL_MS || String(30 * 60_000), 10),
    cleanupMs: parseInt(process.env.REPO_POOL_CLEANUP_MS || String(5 * 60_000), 10),
  },

  schedules: {
    maxTurns: parseInt(process.env.SCHEDULE_MAX_TURNS || '500', 10) || 500,
  },

  video: {
    renderWorkers: parseInt(process.env.VIDEO_RENDER_WORKERS || '', 10) || defaultRenderWorkers(),
    maxSubframes: parseInt(process.env.VIDEO_MAX_SUBFRAMES || '16', 10) || 16,
    ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
    maxTurns: parseInt(process.env.VIDEO_MAX_TURNS || '300', 10) || 300,
    sharedSlot: process.env.VIDEO_SHARED_SLOT === 'true',
  },

  review: {
    label: process.env.REVIEW_LABEL || 'soporti-review',
    reviewerLogin: process.env.REVIEW_REVIEWER_LOGIN || '',
    concurrency: parseInt(process.env.REVIEW_CONCURRENCY || '1', 10) || 1,
    maxTurns: parseInt(process.env.REVIEW_MAX_TURNS || '200', 10) || 200,
    reviewOnPush: process.env.REVIEW_ON_PUSH !== 'false',
    pushDebounceMs: parseInt(process.env.REVIEW_PUSH_DEBOUNCE_MS || '120000', 10) || 120000,
  },
}

if (config.jwt.secret === 'change-me-to-a-long-random-string') {
  console.error('JWT_SECRET is still the .env.example placeholder. Set a real secret (e.g. `openssl rand -hex 32`).')
  process.exit(1)
}
if (!process.env.PUBLIC_URL && process.env.NODE_ENV === 'production') {
  console.warn(
    `[config] PUBLIC_URL is not set: OAuth discovery and MCP access tokens will announce ${config.publicUrl}. ` +
      'Set it to the URL your MCP clients actually connect to, or they cannot complete the OAuth flow.'
  )
}
if (config.jwt.secret.length < 32) {
  console.warn('[config] JWT_SECRET is shorter than 32 characters — consider a longer secret (`openssl rand -hex 32`).')
}

export default config
