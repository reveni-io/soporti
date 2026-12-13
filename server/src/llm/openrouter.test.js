import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import { Agent, run, setTracingDisabled } from '@openai/agents'
import { defineTool } from '../agent/define-tool.js'

const createOpenAICompatible = vi.fn()
const compatibleProvider = vi.fn(modelId => ({ provider: 'openrouter', modelId }))
vi.mock('@ai-sdk/openai-compatible', () => ({
  createOpenAICompatible: options => {
    createOpenAICompatible(options)
    return compatibleProvider
  },
}))

const aisdk = vi.fn(rawModel => ({ wrapped: rawModel }))
vi.mock('@openai/agents-extensions/ai-sdk', () => ({ aisdk }))

const getOpenRouterApiKey = vi.fn()
const getOpenRouterModel = vi.fn()
vi.mock('./settings.js', () => ({ getOpenRouterApiKey, getOpenRouterModel }))

const provider = await import('./openrouter.js')

beforeEach(() => {
  createOpenAICompatible.mockReset()
  compatibleProvider.mockClear()
  aisdk.mockClear()
  getOpenRouterApiKey.mockReset()
  getOpenRouterModel.mockReset()
  provider._resetOpenRouterProviderForTests()
})

describe('the OpenRouter provider contract', () => {
  it('exposes its id, label and state model', () => {
    expect(provider.id).toBe('openrouter')
    expect(provider.label).toBe('OpenRouter')
    expect(provider.continuationToken).toBe(false)
    expect(provider.replaysReasoning).toBe(false)
  })
})

describe('isConfigured', () => {
  it('requires both the api key and the model', async () => {
    getOpenRouterApiKey.mockResolvedValue('sk-or-v1')
    getOpenRouterModel.mockResolvedValue('deepseek/deepseek-chat')

    expect(await provider.isConfigured()).toBe(true)
  })

  it('is false when the key is missing', async () => {
    getOpenRouterApiKey.mockResolvedValue(null)
    getOpenRouterModel.mockResolvedValue('deepseek/deepseek-chat')

    expect(await provider.isConfigured()).toBe(false)
  })

  it('is false when the model is missing', async () => {
    getOpenRouterApiKey.mockResolvedValue('sk-or-v1')
    getOpenRouterModel.mockResolvedValue(null)

    expect(await provider.isConfigured()).toBe(false)
  })

  it('checks the model it is given instead of the stored one', async () => {
    getOpenRouterApiKey.mockResolvedValue('sk-or-v1')
    getOpenRouterModel.mockResolvedValue(null)

    expect(await provider.isConfigured({ modelId: 'moonshotai/kimi-k2' })).toBe(true)
    expect(getOpenRouterModel).not.toHaveBeenCalled()
  })
})

describe('buildModel', () => {
  it('wraps the chat completions model for the agents SDK', async () => {
    getOpenRouterApiKey.mockResolvedValue('sk-or-v1')
    getOpenRouterModel.mockResolvedValue('deepseek/deepseek-chat')

    const result = await provider.buildModel()

    expect(createOpenAICompatible).toHaveBeenCalledWith({
      name: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-v1',
      supportsStructuredOutputs: true,
    })
    expect(compatibleProvider).toHaveBeenCalledWith('deepseek/deepseek-chat')
    expect(aisdk).toHaveBeenCalledWith({ provider: 'openrouter', modelId: 'deepseek/deepseek-chat' })
    expect(result).toEqual({
      modelId: 'deepseek/deepseek-chat',
      model: { wrapped: { provider: 'openrouter', modelId: 'deepseek/deepseek-chat' } },
    })
  })

  it('uses the model it is given, so a channel or a subagent can pin its own', async () => {
    getOpenRouterApiKey.mockResolvedValue('sk-or-v1')
    getOpenRouterModel.mockResolvedValue('deepseek/deepseek-chat')

    const result = await provider.buildModel({ modelId: 'anthropic/claude-sonnet-5' })

    expect(result.modelId).toBe('anthropic/claude-sonnet-5')
    expect(compatibleProvider).toHaveBeenCalledWith('anthropic/claude-sonnet-5')
    expect(getOpenRouterModel).not.toHaveBeenCalled()
  })

  it('reuses the client while the key does not change and rebuilds it when it does', async () => {
    getOpenRouterApiKey.mockResolvedValue('sk-or-v1')
    getOpenRouterModel.mockResolvedValue('deepseek/deepseek-chat')

    await provider.buildModel()
    await provider.buildModel()

    expect(createOpenAICompatible).toHaveBeenCalledTimes(1)

    getOpenRouterApiKey.mockResolvedValue('sk-or-v1-rotated')
    await provider.buildModel()

    expect(createOpenAICompatible).toHaveBeenCalledTimes(2)
    expect(createOpenAICompatible).toHaveBeenLastCalledWith({
      name: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-v1-rotated',
      supportsStructuredOutputs: true,
    })
  })

  it('fails with a clear message when the api key is missing', async () => {
    getOpenRouterApiKey.mockResolvedValue(null)
    getOpenRouterModel.mockResolvedValue('deepseek/deepseek-chat')

    await expect(provider.buildModel()).rejects.toThrow(
      'OpenRouter API key not configured. Set it in the admin panel (LLM section).'
    )
    expect(aisdk).not.toHaveBeenCalled()
  })

  it('fails with a clear message when the model is missing', async () => {
    getOpenRouterApiKey.mockResolvedValue('sk-or-v1')
    getOpenRouterModel.mockResolvedValue(null)

    await expect(provider.buildModel()).rejects.toThrow(
      'OpenRouter model not configured. Set it in the admin panel (LLM section).'
    )
    expect(aisdk).not.toHaveBeenCalled()
  })
})

describe('modelSettings', () => {
  it.each(['low', 'medium', 'high', 'xhigh'])('sends the %s effort OpenRouter normalises for every model', effort => {
    expect(provider.modelSettings('deepseek/deepseek-chat', { effort })).toMatchObject({
      providerData: { providerOptions: { openrouter: { reasoningEffort: effort } } },
    })
  })

  it('translates the max effort, which OpenRouter does not accept', () => {
    expect(provider.modelSettings('deepseek/deepseek-chat', { effort: 'max' })).toMatchObject({
      providerData: { providerOptions: { openrouter: { reasoningEffort: 'xhigh' } } },
    })
  })

  it('asks the runner to retry, because the adapter has no retries of its own', () => {
    const { retry } = provider.modelSettings('deepseek/deepseek-chat', { effort: 'high' })

    expect(retry.maxRetries).toBeGreaterThan(0)
    expect(retry.policy).toBeTypeOf('function')
  })

  it('keeps the retries and drops the effort when there is nothing to send', () => {
    const settings = provider.modelSettings('deepseek/deepseek-chat', { effort: 'turbo' })

    expect(settings).not.toHaveProperty('providerData')
    expect(settings.retry.policy).toBeTypeOf('function')
  })
})

describe('retryPolicy', () => {
  it('retries transient transport failures', () => {
    expect(provider.retryPolicy({ normalized: { isAbort: false, isNetworkError: true } })).toBe(true)
  })

  it('retries rate limits and server errors', () => {
    for (const statusCode of [408, 429, 500, 502, 503, 529]) {
      expect(provider.retryPolicy({ normalized: { isAbort: false, isNetworkError: false, statusCode } })).toBe(true)
    }
  })

  it('does not retry a client error the request will never pass', () => {
    for (const statusCode of [400, 401, 403, 404, 422]) {
      expect(provider.retryPolicy({ normalized: { isAbort: false, isNetworkError: false, statusCode } })).toBe(false)
    }
  })

  it('never retries an aborted request', () => {
    expect(provider.retryPolicy({ normalized: { isAbort: true, isNetworkError: true, statusCode: 429 } })).toBe(false)
  })

  it('does not retry when the error carries no status at all', () => {
    expect(provider.retryPolicy({ normalized: { isAbort: false, isNetworkError: false } })).toBe(false)
  })
})

describe('finalAnswerSettings', () => {
  it('forbids tool calls so the last turn answers', () => {
    expect(provider.finalAnswerSettings()).toEqual({ toolChoice: 'none' })
  })
})

describe('modelSettings on the wire', () => {
  const READ_FILE = defineTool({
    name: 'get_file_contents',
    description: 'Read a file of the repository.',
    parameters: z.object({ path: z.string() }),
    execute: async ({ path }) => JSON.stringify({ path, content: 'export const a = 1' }),
  })

  const originalFetch = globalThis.fetch

  beforeEach(() => {
    setTracingDisabled(true)
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  function chatCompletion({ content = 'ok', toolCalls = null } = {}) {
    return new Response(
      JSON.stringify({
        id: 'chatcmpl-1',
        object: 'chat.completion',
        created: 0,
        model: 'deepseek/deepseek-chat',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content, ...(toolCalls ? { tool_calls: toolCalls } : {}) },
            finish_reason: toolCalls ? 'tool_calls' : 'stop',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  }

  async function buildRealModel() {
    const [{ createOpenAICompatible: realFactory }, { aisdk: realAisdk }] = await Promise.all([
      vi.importActual('@ai-sdk/openai-compatible'),
      vi.importActual('@openai/agents-extensions/ai-sdk'),
    ])
    const client = realFactory({
      name: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-v1-test',
      supportsStructuredOutputs: true,
    })

    return realAisdk(client('deepseek/deepseek-chat'))
  }

  function captureBodies() {
    const bodies = []
    globalThis.fetch = vi.fn(async (_url, init) => {
      bodies.push(JSON.parse(init.body))
      return chatCompletion()
    })

    return bodies
  }

  it('sends the effort as reasoning_effort in the request body', async () => {
    const bodies = captureBodies()
    const modelSettings = provider.modelSettings('deepseek/deepseek-chat', { effort: 'high' })
    const agent = new Agent({ name: 'wire', instructions: 'Be brief.', model: await buildRealModel(), modelSettings })

    await run(agent, 'hi', { maxTurns: 1 })

    expect(bodies[0].reasoning_effort).toBe('high')
  })

  it('sends the max effort as xhigh, the highest level OpenRouter accepts', async () => {
    const bodies = captureBodies()
    const modelSettings = provider.modelSettings('deepseek/deepseek-chat', { effort: 'max' })
    const agent = new Agent({ name: 'wire', instructions: 'Be brief.', model: await buildRealModel(), modelSettings })

    await run(agent, 'hi', { maxTurns: 1 })

    expect(bodies[0].reasoning_effort).toBe('xhigh')
  })

  it('keeps the tool definitions the replayed history refers to on the wrap-up turn', async () => {
    const bodies = []
    let call = 0

    globalThis.fetch = vi.fn(async (_url, init) => {
      bodies.push(JSON.parse(init.body))
      call += 1
      if (call === 1) {
        return chatCompletion({
          content: null,
          toolCalls: [
            { id: 'call_1', type: 'function', function: { name: 'get_file_contents', arguments: '{"path":"a.js"}' } },
          ],
        })
      }

      return chatCompletion()
    })

    const model = await buildRealModel()
    const modelSettings = provider.modelSettings('deepseek/deepseek-chat', { effort: 'high' })
    const finalAnswerModelSettings = { ...modelSettings, ...provider.finalAnswerSettings() }
    const agent = new Agent({
      name: 'wrap',
      instructions: 'Read the file when asked.',
      model,
      tools: [READ_FILE],
      modelSettings,
    })

    const first = await run(agent, 'Read a.js', { maxTurns: 2 })
    await run(
      agent.clone({ modelSettings: finalAnswerModelSettings }),
      [...first.history, { role: 'user', content: 'Answer now.' }],
      { maxTurns: 1 }
    )

    const wrapUp = bodies[2]

    expect(wrapUp.tool_choice).toBe('none')
    expect(wrapUp.tools).toHaveLength(1)
    expect(wrapUp.tools[0].function.name).toBe('get_file_contents')
    expect(wrapUp.messages.some(message => message.role === 'tool')).toBe(true)
  })
})

describe('cacheBreakpoint', () => {
  it('adds nothing, because OpenRouter caches on its own', () => {
    expect(provider.cacheBreakpoint()).toEqual({})
  })
})

describe('withToolSearch', () => {
  it('leaves the tools untouched, because no upstream tool search is guaranteed', () => {
    const tools = [{ name: 'get_sentry_issue' }, { name: 'search_code' }]

    expect(provider.withToolSearch(tools, { deferredNames: new Set(['get_sentry_issue']) })).toBe(tools)
  })
})

describe('wrapSession', () => {
  it('hands the session back unmodified', () => {
    const session = { getItems: vi.fn() }

    expect(provider.wrapSession(session)).toBe(session)
  })
})
