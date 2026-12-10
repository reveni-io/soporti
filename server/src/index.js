import { EventEmitter } from 'node:events'
import express from 'express'

EventEmitter.defaultMaxListeners = 20
import config from './config.js'
import { setupSecurity } from './middleware/security.js'
import { requireAuth } from './middleware/auth.js'
import { ConversationStore } from './sessions/conversation-store.js'
import authRouter from './routes/auth.js'
import adminRouter from './routes/admin.js'
import reposRouter from './routes/repos.js'
import attachmentsRouter from './routes/attachments.js'
import chatRoute from './routes/chat.js'
import conversationsRoute from './routes/conversations.js'
import mermaidRouter from './routes/mermaid.js'
import artifactsRouter from './routes/artifacts.js'
import integrationsRouter from './routes/integrations.js'
import statsRouter from './routes/stats.js'
import shareRouter from './routes/share.js'
import userRouter from './routes/user.js'
import skillsRouter from './routes/skills.js'
import apiKeysRouter from './routes/api-keys.js'
import schedulesRoute from './routes/schedules.js'
import legalRouter from './routes/legal.js'
import botsRoute from './routes/bots.js'
import videosRouter from './routes/videos.js'
import analyticsRouter from './routes/analytics.js'
import pushRouter from './routes/push.js'
import wrappedRouter from './routes/wrapped.js'
import voiceRouter from './routes/voice.js'
import mcpRoute from './mcp/route.js'
import oauthRouter from './oauth/route.js'
import { buildAuthorizationServerMetadata, buildProtectedResourceMetadata } from './oauth/metadata.js'
import { AUTHORIZATION_SERVER_METADATA_PATH, OAUTH_BASE_PATH, PROTECTED_RESOURCE_METADATA_PATH } from './constants.js'
import { startSlackBot, stopSlackBot } from './slack/bot.js'
import { recoverInterruptedScheduleRuns, startSchedulePoller, stopSchedulePoller } from './schedules/poller.js'
import { startNotionIndexSync, stopNotionIndexSync } from './notion/index-sync.js'
import { startImageRetention, stopImageRetention } from './documents/image-retention.js'
import { setupReviewWebhook } from './review/index.js'
import { pool } from './repo-pool/index.js'
import { shutdown as shutdownPostgres, isConfigured as isPostgresConfigured } from './postgres/client.js'
import { runMigrations, shutdown as shutdownDb } from './db/index.js'
import { runAsLeader } from './db/leader-lock.js'
import { countAdmins } from './db/users.js'
import { announceSetupCode } from './auth/setup-code.js'
import { getGithubToken, getWebhookSecret } from './github/settings.js'
import { describeProvider } from './llm/model.js'
import { flushLangfuseTracing, registerLangfuseTracing } from './langfuse/tracing.js'
import { recoverInterruptedDrafts } from './video/storyboard.js'
import { startVideoRunner, stopVideoRunner } from './video/runner.js'
import { recoverInterruptedGenerations } from './analytics/generator.js'
import { beginShutdown, drainActiveRuns } from './shutdown/active-runs.js'
import { rejectNewWork } from './shutdown/reject-new-work.js'

registerLangfuseTracing()

const app = express()

setupReviewWebhook(app)

setupSecurity(app)

app.use(express.json({ limit: '2mb' }))

app.get(PROTECTED_RESOURCE_METADATA_PATH, (_req, res) => {
  res.json(buildProtectedResourceMetadata())
})

app.get(AUTHORIZATION_SERVER_METADATA_PATH, (_req, res) => {
  res.json(buildAuthorizationServerMetadata())
})

app.use(requireAuth)

const conversationStore = new ConversationStore()

app.use('/api/auth', authRouter)
app.use('/api/admin', adminRouter)
app.use('/api/repos', reposRouter)
app.use('/api/attachments', attachmentsRouter)
app.post('/api/chat', rejectNewWork)
app.use('/api/mcp', rejectNewWork)
app.use('/api/chat', chatRoute(conversationStore))
app.use('/api/conversations', conversationsRoute(conversationStore))
app.use('/api/mermaid', mermaidRouter)
app.use('/api/artifacts', artifactsRouter)
app.use('/api/integrations', integrationsRouter)
app.use('/api/stats', statsRouter)
app.use('/api/share', shareRouter)
app.use('/api/user', userRouter)
app.use('/api/skills', skillsRouter)
app.use('/api/api-keys', apiKeysRouter)
app.use('/api/schedules', schedulesRoute(conversationStore))
app.use('/api/legal', legalRouter)
app.use('/api/bots', botsRoute(conversationStore))
app.use('/api/videos', videosRouter)
app.use('/api/analytics', analyticsRouter)
app.use('/api/push', pushRouter)
app.use('/api/wrapped', wrappedRouter)
app.use('/api/voice', voiceRouter)
app.use(OAUTH_BASE_PATH, oauthRouter)
app.use('/api/mcp', mcpRoute(conversationStore))

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

app.use((err, _req, res, _next) => {
  console.error('Unhandled error:', err)
  res.status(500).json({ error: 'Internal server error' })
})

const server = app.listen(config.port, async () => {
  console.log(`Server running on http://localhost:${config.port}`)
  console.log('Using OpenAI Agents SDK')

  try {
    await runMigrations()
  } catch (err) {
    console.error('Failed to run database migrations:', err.message)
  }

  try {
    console.log(`PostgreSQL: ${(await isPostgresConfigured()) ? 'configured' : 'not configured'}`)
    if ((await countAdmins()) === 0) {
      console.log('[auth] No admin account exists yet. Open /admin in the web app to create one.')
      announceSetupCode()
    }
    const { label, configured } = await describeProvider()
    if (configured) {
      console.log(`[llm] Provider: ${label}`)
    } else {
      console.log(
        `[llm] ${label} is not configured — set the API key and model in /admin (LLM section) to enable the assistant.`
      )
    }
    if (!(await getGithubToken())) {
      console.log('[github] No GitHub token configured — set it in /admin (GitHub section) to enable repo features.')
    }
    if (!(await getWebhookSecret())) {
      console.log('[review] PR reviews inactive — set the webhook secret in /admin (GitHub section) to enable them.')
    }
  } catch (err) {
    console.error('Failed to check for an admin account:', err.message)
  }

  runAsLeader({ onAcquired: startBackgroundWork, onLost: () => shutdown({ graceMs: 0 }) })
})

async function startBackgroundWork() {
  if (shutdownPromise) return

  try {
    await recoverInterruptedDrafts()
  } catch (err) {
    console.error('Failed to recover interrupted storyboard drafts:', err.message)
  }

  try {
    await startVideoRunner()
  } catch (err) {
    console.error('Failed to start the video runner:', err.message)
  }

  try {
    await recoverInterruptedGenerations()
  } catch (err) {
    console.error('Failed to recover interrupted chart generations:', err.message)
  }

  try {
    await startSlackBot(conversationStore)
  } catch (err) {
    console.error('Failed to start Slack bot:', err.message)
  }

  try {
    await recoverInterruptedScheduleRuns()
  } catch (err) {
    console.error('Failed to re-queue the routine runs a restart interrupted:', err.message)
  }

  startSchedulePoller(conversationStore)
  startImageRetention()
  startNotionIndexSync()
}

let shutdownPromise = null

function shutdown(options) {
  shutdownPromise ??= drainAndExit(options)

  return shutdownPromise
}

async function stopBackgroundWork() {
  stopVideoRunner()
  stopSchedulePoller()
  stopImageRetention()
  stopNotionIndexSync()

  try {
    await stopSlackBot()
  } catch (err) {
    console.error('Failed to stop the Slack bot:', err.message)
  }
}

async function drainAndExit({ graceMs }) {
  beginShutdown()
  server.close()
  await stopBackgroundWork()
  await drainActiveRuns(graceMs)
  await flushLangfuseTracing()
  await pool.shutdown()
  await shutdownPostgres()
  await shutdownDb()
  conversationStore.destroy()
  process.exit(0)
}

process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down...')
  shutdown({ graceMs: config.shutdown.graceMs })
})

process.on('SIGINT', () => {
  console.log('SIGINT received. Shutting down...')
  shutdown({ graceMs: config.shutdown.graceMs })
})
