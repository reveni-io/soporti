import { describe, it, expect, vi, beforeEach } from 'vitest'

const openaiProvider = {
  id: 'openai',
  label: 'OpenAI',
  continuationToken: true,
  replaysReasoning: false,
  isConfigured: vi.fn(),
  buildModel: vi.fn(),
  modelSettings: vi.fn(),
  finalAnswerSettings: vi.fn(),
  cacheBreakpoint: vi.fn(),
  wrapSession: vi.fn(),
  withToolSearch: vi.fn(),
}

const anthropicProvider = {
  id: 'anthropic',
  label: 'Anthropic',
  continuationToken: false,
  replaysReasoning: true,
  isConfigured: vi.fn(),
  buildModel: vi.fn(),
  modelSettings: vi.fn(),
  finalAnswerSettings: vi.fn(),
  cacheBreakpoint: vi.fn(),
  wrapSession: vi.fn(),
  withToolSearch: vi.fn(),
}

const PROVIDERS = { openai: openaiProvider, anthropic: anthropicProvider }

vi.mock('./registry.js', () => ({
  getProvider: id => PROVIDERS[id] ?? PROVIDERS.openai,
  isKnownProvider: id => Object.hasOwn(PROVIDERS, id ?? ''),
}))

const getLlmProvider = vi.fn()
const getReasoningEffort = vi.fn()
const getChannelSelection = vi.fn()
vi.mock('./settings.js', () => ({ getChannelSelection, getLlmProvider, getReasoningEffort }))

const {
  cacheBreakpoint,
  describeProvider,
  isChannelConfigured,
  isConfigured,
  isProviderConfigured,
  resolveModelForAgent,
  usesContinuationToken,
  replaysReasoning,
  withToolSearch,
  wrapSession,
} = await import('./model.js')

beforeEach(() => {
  getLlmProvider.mockReset().mockResolvedValue('openai')
  getReasoningEffort.mockReset().mockResolvedValue('medium')
  getChannelSelection.mockReset().mockResolvedValue({ provider: null, model: null })
  for (const provider of [openaiProvider, anthropicProvider]) {
    provider.isConfigured.mockReset()
    provider.buildModel.mockReset()
    provider.modelSettings.mockReset()
    provider.finalAnswerSettings.mockReset().mockReturnValue({})
    provider.cacheBreakpoint.mockReset()
    provider.wrapSession.mockReset()
    provider.withToolSearch.mockReset()
  }
})

describe('describeProvider', () => {
  it('reports the stored provider label and whether it is configured', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    anthropicProvider.isConfigured.mockResolvedValue(true)

    expect(await describeProvider()).toEqual({ label: 'Anthropic', configured: true })
  })

  it('falls back to the default provider when nothing is stored', async () => {
    getLlmProvider.mockResolvedValue(null)
    openaiProvider.isConfigured.mockResolvedValue(false)

    expect(await describeProvider()).toEqual({ label: 'OpenAI', configured: false })
  })

  it('falls back to the default provider when the stored id is no longer registered', async () => {
    getLlmProvider.mockResolvedValue('gemini')
    openaiProvider.isConfigured.mockResolvedValue(true)

    expect(await describeProvider()).toEqual({ label: 'OpenAI', configured: true })
  })
})

describe('isConfigured', () => {
  it('delegates to the active provider', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    anthropicProvider.isConfigured.mockResolvedValue(true)

    expect(await isConfigured()).toBe(true)
    expect(anthropicProvider.isConfigured).toHaveBeenCalledTimes(1)
    expect(openaiProvider.isConfigured).not.toHaveBeenCalled()
  })
})

describe('resolveModelForAgent', () => {
  it('returns a handle carrying the model, its id and the settings built with the stored effort', async () => {
    getReasoningEffort.mockResolvedValue('high')
    openaiProvider.buildModel.mockResolvedValue({ modelId: 'gpt-5.2-codex', model: 'gpt-5.2-codex' })
    openaiProvider.modelSettings.mockReturnValue({ reasoning: { effort: 'high' } })

    expect(await resolveModelForAgent()).toEqual({
      modelId: 'gpt-5.2-codex',
      model: 'gpt-5.2-codex',
      modelSettings: { reasoning: { effort: 'high' } },
      finalAnswerModelSettings: { reasoning: { effort: 'high' } },
    })
    expect(openaiProvider.modelSettings).toHaveBeenCalledWith('gpt-5.2-codex', { effort: 'high' })
  })

  it('layers the provider final answer settings over the model settings, without changing the regular ones', async () => {
    openaiProvider.buildModel.mockResolvedValue({ modelId: 'gpt-5.2', model: 'gpt-5.2' })
    openaiProvider.modelSettings.mockReturnValue({ reasoning: { effort: 'medium' } })
    openaiProvider.finalAnswerSettings.mockReturnValue({ toolChoice: 'none' })

    const resolved = await resolveModelForAgent()

    expect(resolved.modelSettings).toEqual({ reasoning: { effort: 'medium' } })
    expect(resolved.finalAnswerModelSettings).toEqual({ reasoning: { effort: 'medium' }, toolChoice: 'none' })
  })

  it('falls back to the default effort when nothing is stored', async () => {
    getReasoningEffort.mockResolvedValue(null)
    openaiProvider.buildModel.mockResolvedValue({ modelId: 'gpt-4o', model: 'gpt-4o' })
    openaiProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent()

    expect(openaiProvider.modelSettings).toHaveBeenCalledWith('gpt-4o', { effort: 'medium' })
  })

  it('falls back to the default effort when the stored value is not a supported level', async () => {
    getReasoningEffort.mockResolvedValue('xhigh')
    openaiProvider.buildModel.mockResolvedValue({ modelId: 'gpt-4o', model: 'gpt-4o' })
    openaiProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent()

    expect(openaiProvider.modelSettings).toHaveBeenCalledWith('gpt-4o', { effort: 'medium' })
  })

  it('resolves the effort through the active provider, not the default one', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    getReasoningEffort.mockResolvedValue('low')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-opus-5', model: 'claude-opus-5' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent()

    expect(anthropicProvider.modelSettings).toHaveBeenCalledWith('claude-opus-5', { effort: 'low' })
    expect(openaiProvider.modelSettings).not.toHaveBeenCalled()
  })

  it('surfaces the provider error when the credentials are missing', async () => {
    openaiProvider.buildModel.mockRejectedValue(new Error('OpenAI API key not configured.'))
    await expect(resolveModelForAgent()).rejects.toThrow(/API key not configured/i)
  })

  it('asks the stored provider for its own stored model when called with no options', async () => {
    openaiProvider.buildModel.mockResolvedValue({ modelId: 'gpt-4o', model: 'gpt-4o' })
    openaiProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent()

    expect(openaiProvider.buildModel).toHaveBeenCalledWith({ modelId: null })
  })

  it('builds the named provider and model when both are overridden', async () => {
    getReasoningEffort.mockResolvedValue('high')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-sonnet-5', model: 'wrapped-sonnet' })
    anthropicProvider.modelSettings.mockReturnValue({ retry: { maxRetries: 2 } })

    const resolved = await resolveModelForAgent({ provider: 'anthropic', model: 'claude-sonnet-5' })

    expect(resolved).toEqual({
      modelId: 'claude-sonnet-5',
      model: 'wrapped-sonnet',
      modelSettings: { retry: { maxRetries: 2 } },
      finalAnswerModelSettings: { retry: { maxRetries: 2 } },
    })
    expect(anthropicProvider.buildModel).toHaveBeenCalledWith({ modelId: 'claude-sonnet-5' })
    expect(getLlmProvider).not.toHaveBeenCalled()
    expect(openaiProvider.buildModel).not.toHaveBeenCalled()
  })

  it('falls back to the stored provider when the override is null in both fields', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-opus-5', model: 'claude-opus-5' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ provider: null, model: null })

    expect(anthropicProvider.buildModel).toHaveBeenCalledWith({ modelId: null })
  })

  it('builds the settings from the model the provider resolved, not the one that was asked for', async () => {
    getReasoningEffort.mockResolvedValue('low')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-sonnet-5-20260101', model: 'wrapped' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ provider: 'anthropic', model: 'claude-sonnet-5' })

    expect(anthropicProvider.modelSettings).toHaveBeenCalledWith('claude-sonnet-5-20260101', { effort: 'low' })
  })

  it('still resolves the effort once, globally, for an overridden provider', async () => {
    getReasoningEffort.mockResolvedValue('high')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-sonnet-5', model: 'wrapped' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ provider: 'anthropic', model: 'claude-sonnet-5' })

    expect(getReasoningEffort).toHaveBeenCalledTimes(1)
    expect(anthropicProvider.modelSettings).toHaveBeenCalledWith('claude-sonnet-5', { effort: 'high' })
  })

  it('uses a given effort over the shared one, including the extended levels', async () => {
    getReasoningEffort.mockResolvedValue('low')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-opus-5', model: 'wrapped' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ provider: 'anthropic', model: 'claude-opus-5', effort: 'max' })

    expect(anthropicProvider.modelSettings).toHaveBeenCalledTimes(1)
    expect(anthropicProvider.modelSettings).toHaveBeenCalledWith('claude-opus-5', { effort: 'max' })
    expect(getReasoningEffort).not.toHaveBeenCalled()
  })

  it('falls back to the shared effort when the given one is not a supported level', async () => {
    getReasoningEffort.mockResolvedValue('high')
    openaiProvider.buildModel.mockResolvedValue({ modelId: 'gpt-5.2', model: 'gpt-5.2' })
    openaiProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ provider: 'openai', model: 'gpt-5.2', effort: 'extreme' })

    expect(openaiProvider.modelSettings).toHaveBeenCalledWith('gpt-5.2', { effort: 'high' })
  })
})

describe('isProviderConfigured', () => {
  it('reports whether the named provider has its credentials, not the stored one', async () => {
    getLlmProvider.mockResolvedValue('openai')
    anthropicProvider.isConfigured.mockResolvedValue(true)

    expect(await isProviderConfigured('anthropic')).toBe(true)
    expect(anthropicProvider.isConfigured).toHaveBeenCalledTimes(1)
    expect(openaiProvider.isConfigured).not.toHaveBeenCalled()
  })

  it('returns false when the named provider is missing its credentials', async () => {
    anthropicProvider.isConfigured.mockResolvedValue(false)

    expect(await isProviderConfigured('anthropic')).toBe(false)
  })

  it('hands the caller own model to the provider so no global one is needed', async () => {
    anthropicProvider.isConfigured.mockResolvedValue(true)

    expect(await isProviderConfigured('anthropic', { model: 'claude-sonnet-5' })).toBe(true)
    expect(anthropicProvider.isConfigured).toHaveBeenCalledWith({ modelId: 'claude-sonnet-5' })
  })
})

describe('wrapSession', () => {
  it('lets the active provider decide how to wrap the session', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    const underlying = { id: 'postgres-session' }
    anthropicProvider.wrapSession.mockReturnValue(underlying)

    expect(await wrapSession(underlying)).toBe(underlying)
    expect(anthropicProvider.wrapSession).toHaveBeenCalledWith(underlying)
  })
})

describe('usesContinuationToken', () => {
  it('is true for openai, which stores the conversation server-side', async () => {
    getLlmProvider.mockResolvedValue('openai')
    expect(await usesContinuationToken()).toBe(true)
  })

  it('is false for anthropic, whose messages api is stateless', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    expect(await usesContinuationToken()).toBe(false)
  })
})

describe('replaysReasoning', () => {
  it('reports whether the active provider replays stored reasoning', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    expect(await replaysReasoning()).toBe(true)

    getLlmProvider.mockResolvedValue('openai')
    expect(await replaysReasoning()).toBe(false)
  })

  it('answers for the channel provider, not the active one', async () => {
    getLlmProvider.mockResolvedValue('openai')
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: null })

    expect(await replaysReasoning({ channel: 'bots' })).toBe(true)
  })
})

describe('cacheBreakpoint', () => {
  it('returns the fields the channel provider needs on an input block to cache the prompt up to it', async () => {
    const breakpoint = { providerData: { anthropic: { cacheControl: { type: 'ephemeral' } } } }
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: null })
    anthropicProvider.cacheBreakpoint.mockReturnValue(breakpoint)

    expect(await cacheBreakpoint({ channel: 'review' })).toBe(breakpoint)
    expect(getChannelSelection).toHaveBeenCalledWith('review')
    expect(anthropicProvider.cacheBreakpoint).toHaveBeenCalledTimes(1)
    expect(openaiProvider.cacheBreakpoint).not.toHaveBeenCalled()
  })

  it('falls back to the active provider without a channel', async () => {
    openaiProvider.cacheBreakpoint.mockReturnValue({})

    expect(await cacheBreakpoint()).toEqual({})
    expect(openaiProvider.cacheBreakpoint).toHaveBeenCalledTimes(1)
  })
})

describe('channel selection', () => {
  it('builds the channel provider and model instead of the active ones', async () => {
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: 'claude-haiku-5-5' })
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-haiku-5-5', model: 'wrapped-haiku' })
    anthropicProvider.modelSettings.mockReturnValue({})

    const resolved = await resolveModelForAgent({ channel: 'bots' })

    expect(resolved.model).toBe('wrapped-haiku')
    expect(getChannelSelection).toHaveBeenCalledWith('bots')
    expect(anthropicProvider.buildModel).toHaveBeenCalledWith({ modelId: 'claude-haiku-5-5' })
    expect(openaiProvider.buildModel).not.toHaveBeenCalled()
  })

  it('follows the active provider and its model when the channel has no override', async () => {
    getLlmProvider.mockResolvedValue('anthropic')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-sonnet-5-5', model: 'wrapped' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ channel: 'chat' })

    expect(anthropicProvider.buildModel).toHaveBeenCalledWith({ modelId: null })
  })

  it('uses the channel provider with its own stored model when the channel names no model', async () => {
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: null })
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-sonnet-5-5', model: 'wrapped' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ channel: 'mcp' })

    expect(anthropicProvider.buildModel).toHaveBeenCalledWith({ modelId: null })
    expect(getLlmProvider).not.toHaveBeenCalled()
  })

  it('runs a channel model on the active provider when the channel names no provider', async () => {
    getChannelSelection.mockResolvedValue({ provider: null, model: 'gpt-6-luna' })
    openaiProvider.buildModel.mockResolvedValue({ modelId: 'gpt-6-luna', model: 'gpt-6-luna' })
    openaiProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ channel: 'review' })

    expect(openaiProvider.buildModel).toHaveBeenCalledWith({ modelId: 'gpt-6-luna' })
  })

  it('ignores a stored channel provider that is no longer registered', async () => {
    getChannelSelection.mockResolvedValue({ provider: 'gemini', model: null })
    getLlmProvider.mockResolvedValue('anthropic')
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-sonnet-5-5', model: 'wrapped' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ channel: 'bots' })

    expect(anthropicProvider.buildModel).toHaveBeenCalledWith({ modelId: null })
  })

  it('lets an explicit provider override win over the channel', async () => {
    getChannelSelection.mockResolvedValue({ provider: 'openai', model: 'gpt-6-luna' })
    anthropicProvider.buildModel.mockResolvedValue({ modelId: 'claude-opus-5', model: 'wrapped' })
    anthropicProvider.modelSettings.mockReturnValue({})

    await resolveModelForAgent({ channel: 'chat', provider: 'anthropic', model: 'claude-opus-5' })

    expect(anthropicProvider.buildModel).toHaveBeenCalledWith({ modelId: 'claude-opus-5' })
    expect(getChannelSelection).not.toHaveBeenCalled()
  })

  it('reports whether the channel provider can run the channel model', async () => {
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: 'claude-haiku-5-5' })
    anthropicProvider.isConfigured.mockResolvedValue(false)

    expect(await isChannelConfigured('bots')).toBe(false)
    expect(anthropicProvider.isConfigured).toHaveBeenCalledWith({ modelId: 'claude-haiku-5-5' })
  })

  it('wraps the session with the channel provider', async () => {
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: null })
    const underlying = { id: 'postgres-session' }
    anthropicProvider.wrapSession.mockReturnValue(underlying)

    expect(await wrapSession(underlying, { channel: 'bots' })).toBe(underlying)
    expect(anthropicProvider.wrapSession).toHaveBeenCalledWith(underlying)
    expect(openaiProvider.wrapSession).not.toHaveBeenCalled()
  })

  it('reports the continuation token of the channel provider, not the active one', async () => {
    getLlmProvider.mockResolvedValue('openai')
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: null })

    expect(await usesContinuationToken({ channel: 'bots' })).toBe(false)
    expect(await usesContinuationToken()).toBe(true)
  })
})

describe('withToolSearch', () => {
  const DEFERRED = new Set(['sentry_search'])

  it('hands the tools to the channel provider with its model and the deferred names', async () => {
    const tools = [{ name: 'read_file' }, { name: 'sentry_search' }]
    const searchable = [...tools, { name: 'tool_search' }]
    getChannelSelection.mockResolvedValue({ provider: 'anthropic', model: 'claude-haiku-5-5' })
    anthropicProvider.withToolSearch.mockResolvedValue(searchable)

    expect(await withToolSearch(tools, { channel: 'bots', deferredNames: DEFERRED })).toBe(searchable)
    expect(anthropicProvider.withToolSearch).toHaveBeenCalledTimes(1)
    expect(anthropicProvider.withToolSearch).toHaveBeenCalledWith(tools, {
      modelId: 'claude-haiku-5-5',
      deferredNames: DEFERRED,
    })
  })

  it('leaves the tools alone when none of them can be deferred', async () => {
    const tools = [{ name: 'read_file' }]

    expect(await withToolSearch(tools, { deferredNames: DEFERRED })).toBe(tools)
    expect(openaiProvider.withToolSearch).not.toHaveBeenCalled()
    expect(getLlmProvider).not.toHaveBeenCalled()
  })
})
