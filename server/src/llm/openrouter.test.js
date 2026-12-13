import { describe, it, expect, vi, beforeEach } from 'vitest'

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

describe('finalAnswerSettings', () => {
  it('forbids tool calls so the last turn answers', () => {
    expect(provider.finalAnswerSettings()).toEqual({ toolChoice: 'none' })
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
