import { randomUUID } from 'node:crypto'
import { Agent } from '@openai/agents'
import { resolveModelForAgent, withToolSearch } from '../llm/model.js'
import {
  buildAgentTools,
  DEFERRED_TOOL_NAMES,
  excludeToolsByName,
  REPO_TOOL_NAMES,
  restrictToolsByName,
} from './tools.js'
import {
  buildBasePrompt,
  buildBotDirectoryPrompt,
  buildBotPrompt,
  buildCurrentDatePrompt,
  buildSourceInstructions,
  buildProfileInstructions,
  buildSkillsPrompt,
  buildSubagentsPrompt,
  buildVoicePrompt,
} from './system-prompt.js'
import { buildSubagentTools, claimedToolNames, parentConfiguredFlags, resolveActiveSubagents } from './subagents.js'
import { listBotMemories } from '../db/bot-memories.js'
import { listBotSkills } from '../db/bot-skills.js'
import { listBots } from '../db/bots.js'
import { getMainAgentTools } from './settings.js'
import { describeInstant, resolveUserZone } from './clock.js'
import { isYoloMode, buildSourcePolicy } from './sources.js'
import { buildRepoCatalogPrompt } from './repo-catalog.js'
import { areShortcutWritesEnabled, isShortcutConfigured } from '../shortcut/settings.js'
import { isSentryConfigured } from '../sentry/settings.js'
import { isDriveConfigured } from '../google-drive/settings.js'
import { isNotionConfigured } from '../notion/settings.js'
import { isHelpjuiceConfigured } from '../helpjuice/settings.js'
import { isPostgresConfigured } from '../postgres/settings.js'
import { isBetterstackConfigured } from '../betterstack/settings.js'
import { isAwsConfigured } from '../aws/settings.js'
import { isGranolaConfigured } from '../granola/settings.js'
import {
  isGmailConfigured,
  isGmailDraftsConfigured,
  isGmailLabelsConfigured,
  isGoogleCalendarConfigured,
} from '../google-workspace/settings.js'
import { getFigmaCommentsEnabled, isFigmaConfigured } from '../figma/settings.js'
import { getZendeskConnection } from '../zendesk/settings.js'
import { isSendcloudConfigured } from '../sendcloud/settings.js'
import { resolveHubspotAccess } from '../hubspot/settings.js'
import { isSlackConfigured } from '../slack/settings.js'
import { isConfigured as isWebSearchConfigured } from '../web-search/client.js'
import { areGithubWritesEnabled } from '../github/settings.js'
import { getCodeChangeSession } from '../code-changes/index.js'
import { listUsableGuards } from '../guards/registry.js'
import * as shopify from '../shopify/client.js'

function resolveBotRole(bot, { unattended }) {
  if (!bot) return { botId: null, memoryBotId: null, canManageRoutines: false }

  const canManageRoutines = Boolean(bot.id) && !unattended

  return { botId: canManageRoutines ? bot.id : null, memoryBotId: bot.id ?? null, canManageRoutines }
}

async function loadBotMemories(memoryBotId, userId) {
  if (!memoryBotId) return null

  return listBotMemories({ botId: memoryBotId, userId })
}

async function loadBotSkills(memoryBotId, userId) {
  if (!memoryBotId) return null

  return listBotSkills({ botId: memoryBotId, userId })
}

async function loadOtherBots(askBot, { userId, bot }) {
  if (!askBot || !userId) return []

  try {
    const bots = await listBots(userId)

    return bots.filter(candidate => candidate.id !== bot?.id)
  } catch (err) {
    console.error('[bots] Failed to list the bots that can take a request:', err)
    return []
  }
}

function composeBotPrompt(bot, options) {
  if (!bot) return ''

  return buildBotPrompt(bot, options)
}

function resolveCodeChanges(githubWrites, conversationId) {
  if (!githubWrites) return null

  return getCodeChangeSession(conversationId ?? randomUUID())
}

function buildSourceSection(selectedSources, configured, { hasRepoTools, hasNoTools, keepsEveryRepo }) {
  if (hasNoTools) return ''

  return buildSourceInstructions(selectedSources, configured, { hasRepoTools, keepsEveryRepo })
}

export async function createAgent(
  selectedSources,
  profile,
  {
    customInstructions = '',
    skills: invokedSkills = [],
    skillArguments = '',
    userId = null,
    conversationId = null,
    onArtifactPublished = null,
    onNestedToolCall = null,
    onNestedToolResult = null,
    onNestedUsage = null,
    unattended = false,
    delegated = false,
    timezone = null,
    bot = null,
    slackChannelId = null,
    guardCases = null,
    channel = null,
    voice = false,
    askBot = null,
    botRoutines = null,
    handlingRequest = null,
    canWriteMemory = true,
    turnToolNames = null,
    onBotSkill = null,
    requestText = null,
    stopSignal = null,
    gmailWrites = [],
    hasNoTools = false,
    keepsEveryRepo = false,
  } = {}
) {
  const { zone, isUserTimezone } = resolveUserZone(timezone)
  const policy = buildSourcePolicy(selectedSources, { keepsEveryRepo })
  const { botId, memoryBotId, canManageRoutines } = resolveBotRole(bot, { unattended })

  const [
    shortcutConfigured,
    sentryConfigured,
    driveConfigured,
    notionConfigured,
    helpjuiceConfigured,
    postgresConfigured,
    shopifyConfigured,
    betterstackConfigured,
    awsConfigured,
    granolaConfigured,
    gmailConfigured,
    gmailDrafts,
    gmailLabels,
    calendarConfigured,
    figmaConfigured,
    zendeskConnection,
    sendcloudConfigured,
    hubspotAccess,
    shortcutWrites,
    figmaCommentsEnabled,
    slackConfigured,
    webSearchConfigured,
    githubWrites,
    catalogPrompt,
    subagents,
    mainAgentTools,
    guards,
    memories,
    botSkills,
    otherBots,
  ] = await Promise.all([
    isShortcutConfigured(),
    isSentryConfigured(),
    isDriveConfigured(),
    isNotionConfigured(),
    isHelpjuiceConfigured(),
    isPostgresConfigured(),
    shopify.isConfigured(),
    isBetterstackConfigured(),
    isAwsConfigured(),
    isGranolaConfigured(userId),
    isGmailConfigured(userId),
    isGmailDraftsConfigured(userId),
    isGmailLabelsConfigured(userId),
    isGoogleCalendarConfigured(userId),
    isFigmaConfigured(),
    getZendeskConnection(userId),
    isSendcloudConfigured(),
    resolveHubspotAccess({ userId, unattended, delegated }),
    areShortcutWritesEnabled(),
    getFigmaCommentsEnabled(),
    isSlackConfigured(),
    isWebSearchConfigured(),
    areGithubWritesEnabled(),
    isYoloMode(selectedSources) ? buildRepoCatalogPrompt() : '',
    hasNoTools ? [] : resolveActiveSubagents(),
    getMainAgentTools(),
    listUsableGuards(),
    loadBotMemories(memoryBotId, userId),
    loadBotSkills(memoryBotId, userId),
    loadOtherBots(askBot, { userId, bot }),
  ])
  const botPrompt = composeBotPrompt(bot, { canManageRoutines, canWriteMemory, memories, skills: botSkills, zone })
  const configured = {
    shortcutConfigured,
    sentryConfigured,
    driveConfigured,
    notionConfigured,
    helpjuiceConfigured,
    postgresConfigured,
    shopifyConfigured,
    betterstackConfigured,
    awsConfigured,
    granolaConfigured,
    gmailConfigured,
    calendarConfigured,
    figmaConfigured,
    zendeskConfigured: Boolean(zendeskConnection),
    sendcloudConfigured,
    hubspotConfigured: Boolean(hubspotAccess),
    slackConfigured,
    webSearchConfigured,
  }

  const toolContext = {
    userId,
    conversationId,
    onArtifactPublished,
    timezone: zone,
    shortcutWrites,
    figmaComments: figmaConfigured && figmaCommentsEnabled,
    zendeskWrites: Boolean(zendeskConnection?.writesEnabled),
    gmailDrafts,
    gmailLabels,
    slackConfigured,
    slackChannelId,
    hubspot: hubspotAccess,
    botId,
    memoryBotId,
    canWriteMemory,
    botSkills,
    turnToolNames,
    onBotSkill,
    onRoutineChanged: handlingRequest?.onRoutineChanged ?? null,
    otherBots,
    askBot,
    botRoutines,
    profile,
    guards,
    guardCases,
    codeChanges: resolveCodeChanges(githubWrites, conversationId),
    requestText,
    stopSignal,
    gmailWrites,
  }
  const registered = hasNoTools ? [] : buildAgentTools(policy, configured, toolContext)
  const allowed = mainAgentTools ? restrictToolsByName(registered, mainAgentTools) : registered
  const subagentTools = await buildSubagentTools(subagents, registered, {
    onNestedToolCall,
    onNestedToolResult,
    onNestedUsage,
    repoCatalogPrompt: catalogPrompt,
  })
  const parentTools = excludeToolsByName(allowed, claimedToolNames(subagents))

  const candidateTools = [...parentTools, ...subagentTools]
  const [{ model, modelSettings }, tools] = await Promise.all([
    resolveModelForAgent({ channel }),
    withToolSearch(candidateTools, { channel, deferredNames: DEFERRED_TOOL_NAMES }),
  ])
  const loadsToolsOnDemand = tools !== candidateTools

  const parentToolNames = new Set(parentTools.map(candidate => candidate.name))
  const hasRepoTools = parentTools.some(candidate => REPO_TOOL_NAMES.has(candidate.name))
  const parentConfigured = parentConfiguredFlags(configured, parentTools)

  const sourceInstructions = buildSourceSection(selectedSources, parentConfigured, {
    hasRepoTools,
    hasNoTools,
    keepsEveryRepo,
  })
  const profileInstructions = buildProfileInstructions(profile)
  const userInstructions = typeof customInstructions === 'string' ? customInstructions.trim() : ''
  const skillsPrompt = buildSkillsPrompt(invokedSkills, skillArguments)
  const subagentsPrompt = buildSubagentsPrompt(subagents)

  const parts = [
    buildBasePrompt(policy, {
      hasActiveSkills: Boolean(skillsPrompt),
      configured: parentConfigured,
      canRenderArtifacts: Boolean(conversationId),
      rendersMarkdownImages: Boolean(conversationId),
      hasRepoTools,
      toolNames: parentToolNames,
      unattended,
      hubspot: hubspotAccess,
      loadsToolsOnDemand,
    }),
  ]
  if (botPrompt) parts.push(botPrompt)
  if (askBot && otherBots.length > 0) {
    parts.push(buildBotDirectoryPrompt(otherBots, { canRunRoutines: Boolean(botRoutines) }))
  }
  const datePrompt = buildCurrentDatePrompt(describeInstant(new Date(), zone), { isUserTimezone })
  const contextLines = [datePrompt, sourceInstructions].filter(Boolean)
  parts.push(profileInstructions, `## Current context\n\n${contextLines.join('\n\n')}`)
  if (catalogPrompt && hasRepoTools) parts.push(catalogPrompt)
  if (userInstructions) {
    parts.push(
      `## User preferences\n\nThe user has provided the following personal instructions. Follow them whenever they don't conflict with the safety and behavior rules above:\n\n${userInstructions}`
    )
  }
  if (subagentsPrompt) parts.push(subagentsPrompt)
  if (skillsPrompt) parts.push(skillsPrompt)
  if (voice) parts.push(buildVoicePrompt())

  return new Agent({
    name: 'Soporti',
    model,
    instructions: parts.join('\n\n'),
    tools,
    modelSettings,
  })
}
