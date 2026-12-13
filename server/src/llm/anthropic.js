import { randomUUID } from 'node:crypto'
import { anthropic as anthropicTools, createAnthropic } from '@ai-sdk/anthropic'
import { aiSdkToolSearchTool, aisdk } from '@openai/agents-extensions/ai-sdk'
import { getAnthropicApiKey, getAnthropicModel } from './settings.js'
import { WRITE_TOOL_NAMES } from '../agent/sources.js'

export const id = 'anthropic'
export const label = 'Anthropic'
export const continuationToken = false
export const replaysReasoning = true

const MAX_RETRIES = 2
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504, 529])
const EFFORT_LEVELS = new Set(['low', 'medium', 'high', 'xhigh', 'max'])
const CLEAR_TOOL_RESULTS_TRIGGER_TOKENS = 600_000
const KEPT_TOOL_USES = 10
const MIN_CLEARED_TOKENS = 100_000
const HTTP_URL_RE = /^https?:\/\//
const ANTHROPIC_IMAGE_MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
const REASONING_PART_TYPES = new Set(['reasoning-start', 'reasoning-delta', 'reasoning-end'])
const THINKING = { type: 'adaptive', blockBinding: { prefixMismatchBehavior: 'drop_block' } }
const EPHEMERAL_CACHE = { type: 'ephemeral' }
const CONTEXT_MANAGEMENT = {
  edits: [
    {
      type: 'clear_tool_uses_20250919',
      trigger: { type: 'input_tokens', value: CLEAR_TOOL_RESULTS_TRIGGER_TOKENS },
      keep: { type: 'tool_uses', value: KEPT_TOOL_USES },
      clearAtLeast: { type: 'input_tokens', value: MIN_CLEARED_TOKENS },
      excludeTools: WRITE_TOOL_NAMES,
    },
  ],
}

export async function isConfigured({ modelId = null } = {}) {
  const [key, model] = await Promise.all([getAnthropicApiKey(), modelId ?? getAnthropicModel()])
  return Boolean(key && model)
}

export async function buildModel({ modelId: override = null } = {}) {
  const key = await getAnthropicApiKey()
  if (!key) {
    throw new Error('Anthropic API key not configured. Set it in the admin panel (LLM section).')
  }

  const modelId = override ?? (await getAnthropicModel())
  if (!modelId) {
    throw new Error('Anthropic model not configured. Set it in the admin panel (LLM section).')
  }

  return { modelId, model: aisdk(forAnthropic(createAnthropic({ apiKey: key })(modelId))) }
}

function toAnthropicToolContentPart(part) {
  if (part.type !== 'media') return part
  if (HTTP_URL_RE.test(part.data)) return { type: 'image-url', url: part.data }
  if (!ANTHROPIC_IMAGE_MEDIA_TYPES.has(part.mediaType)) return part

  return { type: 'image-data', data: part.data, mediaType: part.mediaType }
}

function toAnthropicToolPart(part) {
  if (part.type !== 'tool-result' || part.output.type !== 'content') return part

  return { ...part, output: { ...part.output, value: part.output.value.map(toAnthropicToolContentPart) } }
}

function toAnthropicMessage(message) {
  if (message.role !== 'tool') return message

  return { ...message, content: message.content.map(toAnthropicToolPart) }
}

function withoutStrict(tool) {
  if (tool.type !== 'function') return tool

  const { strict: _strict, ...looseTool } = tool
  return looseTool
}

function toAnthropicCallOptions(options) {
  const callOptions = { ...options, prompt: options.prompt.map(toAnthropicMessage) }
  if (options.tools) callOptions.tools = options.tools.map(withoutStrict)

  return callOptions
}

function withResponseScopedReasoningIds(stream) {
  const responseScope = randomUUID()

  return stream.pipeThrough(
    new TransformStream({
      transform(part, controller) {
        const isReasoning = REASONING_PART_TYPES.has(part.type)
        controller.enqueue(isReasoning ? { ...part, id: `${responseScope}:${part.id}` } : part)
      },
    })
  )
}

async function streamFromAnthropic(model, options) {
  const result = await model.doStream(toAnthropicCallOptions(options))

  return { ...result, stream: withResponseScopedReasoningIds(result.stream) }
}

function forAnthropic(model) {
  return {
    get specificationVersion() {
      return model.specificationVersion
    },
    get provider() {
      return model.provider
    },
    get modelId() {
      return model.modelId
    },
    get supportedUrls() {
      return model.supportedUrls
    },
    doGenerate: options => model.doGenerate(toAnthropicCallOptions(options)),
    doStream: options => streamFromAnthropic(model, options),
  }
}

export function retryPolicy({ normalized }) {
  if (normalized.isAbort) return false
  if (normalized.isNetworkError) return true

  return normalized.statusCode !== undefined && RETRYABLE_STATUS.has(normalized.statusCode)
}

export function modelSettings(_modelId, { effort } = {}) {
  const anthropicOptions = {
    thinking: THINKING,
    cacheControl: EPHEMERAL_CACHE,
    contextManagement: CONTEXT_MANAGEMENT,
  }

  if (EFFORT_LEVELS.has(effort)) anthropicOptions.effort = effort

  return {
    retry: { maxRetries: MAX_RETRIES, policy: retryPolicy },
    providerData: { providerOptions: { anthropic: anthropicOptions } },
  }
}

export function finalAnswerSettings() {
  return {}
}

export function cacheBreakpoint() {
  return { providerData: { anthropic: { cacheControl: EPHEMERAL_CACHE } } }
}

function deferTool(tool) {
  return { ...tool, providerData: { ...tool.providerData, anthropic: { deferLoading: true } } }
}

export function withToolSearch(tools, { deferredNames }) {
  const marked = tools.map(tool => (deferredNames.has(tool.name) ? deferTool(tool) : tool))

  return [...marked, aiSdkToolSearchTool(anthropicTools.tools.toolSearchBm25_20251119())]
}

export function wrapSession(underlyingSession) {
  return underlyingSession
}
