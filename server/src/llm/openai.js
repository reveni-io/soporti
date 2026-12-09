import OpenAI from 'openai'
import { OpenAIResponsesCompactionSession, setDefaultOpenAIClient, toolSearchTool } from '@openai/agents'
import { getOpenAIApiKey, getOpenAIModel } from './settings.js'

export const id = 'openai'
export const label = 'OpenAI'
export const continuationToken = true
export const replaysReasoning = false

const CODEX_MODELS = /codex/i
const REASONING_MODELS = /^(gpt-5|o\d)/i
const TOOL_SEARCH_MODELS = /^gpt-(5\.([4-9]|\d{2,})|[6-9]|\d{2,})(?!\d)/i
const CODEX_VERBOSITY = 'medium'
const EFFORT_FALLBACKS = new Map([
  ['xhigh', 'high'],
  ['max', 'high'],
])

let clientInstance = null
let clientInstanceKey = null

async function getClient() {
  const key = await getOpenAIApiKey()
  if (!key) return null

  if (!clientInstance || clientInstanceKey !== key) {
    clientInstance = new OpenAI({ apiKey: key })
    clientInstanceKey = key
    setDefaultOpenAIClient(clientInstance)
  }
  return clientInstance
}

export async function isConfigured({ modelId = null } = {}) {
  const [key, model] = await Promise.all([getOpenAIApiKey(), modelId ?? getOpenAIModel()])
  return Boolean(key && model)
}

export async function buildModel({ modelId: override = null } = {}) {
  const client = await getClient()
  if (!client) {
    throw new Error('OpenAI API key not configured. Set it in the admin panel (LLM section).')
  }

  const modelId = override ?? (await getOpenAIModel())
  if (!modelId) {
    throw new Error('OpenAI model not configured. Set it in the admin panel (LLM section).')
  }

  return { modelId, model: modelId }
}

function supportedEffort(effort) {
  return EFFORT_FALLBACKS.get(effort) ?? effort
}

export function modelSettings(modelId, { effort } = {}) {
  if (!effort) return {}

  const reasoning = { effort: supportedEffort(effort) }
  if (CODEX_MODELS.test(modelId)) return { reasoning, text: { verbosity: CODEX_VERBOSITY } }
  if (!REASONING_MODELS.test(modelId)) return {}

  return { reasoning }
}

export function finalAnswerSettings() {
  return { toolChoice: 'none' }
}

export function cacheBreakpoint() {
  return {}
}

export async function withToolSearch(tools, { modelId, deferredNames }) {
  const resolved = modelId ?? (await getOpenAIModel())
  if (!TOOL_SEARCH_MODELS.test(resolved ?? '')) return tools

  const marked = tools.map(tool => (deferredNames.has(tool.name) ? { ...tool, deferLoading: true } : tool))
  return [...marked, toolSearchTool()]
}

export async function wrapSession(underlyingSession) {
  const client = await getClient()
  if (!client) return underlyingSession

  return new OpenAIResponsesCompactionSession({ underlyingSession, client })
}

export function _resetOpenAIClientForTests() {
  clientInstance = null
  clientInstanceKey = null
}
