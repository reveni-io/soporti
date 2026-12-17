import { describe, it, expect, vi, beforeEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const {
  getLlmProvider,
  setLlmProvider,
  getOpenAIApiKey,
  setOpenAIApiKey,
  getOpenAIModel,
  setOpenAIModel,
  getAnthropicApiKey,
  setAnthropicApiKey,
  getAnthropicModel,
  setAnthropicModel,
  getOpenRouterApiKey,
  setOpenRouterApiKey,
  getOpenRouterModel,
  setOpenRouterModel,
  getProviderModel,
  getReasoningEffort,
  setReasoningEffort,
  getChannelSelection,
  setChannelProvider,
  setChannelModel,
  REASONING_EFFORT_KEY,
  LLM_PROVIDER_KEY,
  OPENAI_API_KEY_KEY,
  OPENAI_MODEL_KEY,
  ANTHROPIC_API_KEY_KEY,
  ANTHROPIC_MODEL_KEY,
  OPENROUTER_API_KEY_KEY,
  OPENROUTER_MODEL_KEY,
  _resetLlmSettingsCacheForTests,
} = await import('./settings.js')
const { encryptSecret } = await import('../auth/secret-cipher.js')

beforeEach(() => {
  getConfigValue.mockReset()
  setConfigValue.mockReset()
  _resetLlmSettingsCacheForTests()
})

describe('getLlmProvider', () => {
  it('returns the stored provider id', async () => {
    getConfigValue.mockResolvedValue('anthropic')
    expect(await getLlmProvider()).toBe('anthropic')
    expect(getConfigValue).toHaveBeenCalledWith(LLM_PROVIDER_KEY)
  })

  it('returns null when unset so the caller can fall back to the default', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getLlmProvider()).toBeNull()
  })

  it('saves the provider and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue('openai')
    expect(await getLlmProvider()).toBe('openai')

    getConfigValue.mockResolvedValue('anthropic')
    await setLlmProvider('anthropic')

    expect(await getLlmProvider()).toBe('anthropic')
    expect(setConfigValue).toHaveBeenCalledWith(LLM_PROVIDER_KEY, 'anthropic')
  })
})

describe('getOpenAIApiKey', () => {
  it('returns the stored key', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-stored'))
    expect(await getOpenAIApiKey()).toBe('sk-stored')
    expect(getConfigValue).toHaveBeenCalledWith(OPENAI_API_KEY_KEY)
  })

  it('returns null when unset or empty', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getOpenAIApiKey()).toBeNull()

    _resetLlmSettingsCacheForTests()
    getConfigValue.mockResolvedValue('')
    expect(await getOpenAIApiKey()).toBeNull()
  })

  it('decrypts a key stored encrypted', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-stored'))

    expect(await getOpenAIApiKey()).toBe('sk-stored')
  })

  it('caches the value between reads', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-stored'))
    await getOpenAIApiKey()
    await getOpenAIApiKey()
    expect(getConfigValue).toHaveBeenCalledTimes(1)
  })

  it('invalidates the cache when the key is saved', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-old'))
    expect(await getOpenAIApiKey()).toBe('sk-old')

    getConfigValue.mockResolvedValue(encryptSecret('sk-new'))
    await setOpenAIApiKey('sk-new')

    expect(await getOpenAIApiKey()).toBe('sk-new')
    expect(setConfigValue).toHaveBeenCalledWith(OPENAI_API_KEY_KEY, expect.stringMatching(/^v1:/))
  })
})

describe('getOpenAIModel', () => {
  it('returns the stored model (trimmed)', async () => {
    getConfigValue.mockResolvedValue('  gpt-5.2-codex  ')
    expect(await getOpenAIModel()).toBe('gpt-5.2-codex')
    expect(getConfigValue).toHaveBeenCalledWith(OPENAI_MODEL_KEY)
  })

  it('returns null when unset or empty (no default)', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getOpenAIModel()).toBeNull()

    _resetLlmSettingsCacheForTests()
    getConfigValue.mockResolvedValue('   ')
    expect(await getOpenAIModel()).toBeNull()
  })

  it('saves the model and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue('gpt-4o')
    expect(await getOpenAIModel()).toBe('gpt-4o')

    getConfigValue.mockResolvedValue('gpt-5.2-codex')
    await setOpenAIModel('gpt-5.2-codex')

    expect(await getOpenAIModel()).toBe('gpt-5.2-codex')
    expect(setConfigValue).toHaveBeenCalledWith(OPENAI_MODEL_KEY, 'gpt-5.2-codex')
  })
})

describe('getAnthropicApiKey', () => {
  it('returns the stored key or null when unset', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-ant-stored'))
    expect(await getAnthropicApiKey()).toBe('sk-ant-stored')
    expect(getConfigValue).toHaveBeenCalledWith(ANTHROPIC_API_KEY_KEY)

    _resetLlmSettingsCacheForTests()
    getConfigValue.mockResolvedValue('')
    expect(await getAnthropicApiKey()).toBeNull()
  })

  it('saves the key and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-ant-old'))
    expect(await getAnthropicApiKey()).toBe('sk-ant-old')

    getConfigValue.mockResolvedValue(encryptSecret('sk-ant-new'))
    await setAnthropicApiKey('sk-ant-new')

    expect(await getAnthropicApiKey()).toBe('sk-ant-new')
    expect(setConfigValue).toHaveBeenCalledWith(ANTHROPIC_API_KEY_KEY, expect.stringMatching(/^v1:/))
  })
})

describe('getAnthropicModel', () => {
  it('returns the stored model (trimmed) or null when unset', async () => {
    getConfigValue.mockResolvedValue('  claude-opus-5  ')
    expect(await getAnthropicModel()).toBe('claude-opus-5')
    expect(getConfigValue).toHaveBeenCalledWith(ANTHROPIC_MODEL_KEY)

    _resetLlmSettingsCacheForTests()
    getConfigValue.mockResolvedValue('   ')
    expect(await getAnthropicModel()).toBeNull()
  })

  it('saves the model and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue('claude-sonnet-5')
    expect(await getAnthropicModel()).toBe('claude-sonnet-5')

    getConfigValue.mockResolvedValue('claude-opus-5')
    await setAnthropicModel('claude-opus-5')

    expect(await getAnthropicModel()).toBe('claude-opus-5')
    expect(setConfigValue).toHaveBeenCalledWith(ANTHROPIC_MODEL_KEY, 'claude-opus-5')
  })
})

describe('getProviderModel', () => {
  it('returns the stored model of the named provider', async () => {
    getConfigValue.mockImplementation(async key => (key === ANTHROPIC_MODEL_KEY ? 'claude-opus-5' : 'gpt-5.2'))

    expect(await getProviderModel('anthropic')).toBe('claude-opus-5')
    expect(await getProviderModel('openai')).toBe('gpt-5.2')
    expect(getConfigValue).toHaveBeenCalledTimes(2)
    expect(getConfigValue).toHaveBeenCalledWith(OPENAI_MODEL_KEY)
  })

  it('reads the OpenRouter model for its own provider id', async () => {
    getConfigValue.mockImplementation(async key => (key === OPENROUTER_MODEL_KEY ? 'deepseek/deepseek-chat' : null))

    expect(await getProviderModel('openrouter')).toBe('deepseek/deepseek-chat')
    expect(getConfigValue).toHaveBeenCalledWith(OPENROUTER_MODEL_KEY)
  })
})

describe('getOpenRouterApiKey', () => {
  it('returns the stored key or null when unset', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-or-v1-stored'))
    expect(await getOpenRouterApiKey()).toBe('sk-or-v1-stored')
    expect(getConfigValue).toHaveBeenCalledWith(OPENROUTER_API_KEY_KEY)

    _resetLlmSettingsCacheForTests()
    getConfigValue.mockResolvedValue('')
    expect(await getOpenRouterApiKey()).toBeNull()
  })

  it('saves the key and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('sk-or-v1-old'))
    expect(await getOpenRouterApiKey()).toBe('sk-or-v1-old')

    getConfigValue.mockResolvedValue(encryptSecret('sk-or-v1-new'))
    await setOpenRouterApiKey('sk-or-v1-new')

    expect(await getOpenRouterApiKey()).toBe('sk-or-v1-new')
    expect(setConfigValue).toHaveBeenCalledWith(OPENROUTER_API_KEY_KEY, expect.stringMatching(/^v1:/))
  })
})

describe('getOpenRouterModel', () => {
  it('returns the stored model (trimmed) or null when unset', async () => {
    getConfigValue.mockResolvedValue('  deepseek/deepseek-chat  ')
    expect(await getOpenRouterModel()).toBe('deepseek/deepseek-chat')
    expect(getConfigValue).toHaveBeenCalledWith(OPENROUTER_MODEL_KEY)

    _resetLlmSettingsCacheForTests()
    getConfigValue.mockResolvedValue('   ')
    expect(await getOpenRouterModel()).toBeNull()
  })

  it('saves the model and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue('deepseek/deepseek-chat')
    expect(await getOpenRouterModel()).toBe('deepseek/deepseek-chat')

    getConfigValue.mockResolvedValue('moonshotai/kimi-k2')
    await setOpenRouterModel('moonshotai/kimi-k2')

    expect(await getOpenRouterModel()).toBe('moonshotai/kimi-k2')
    expect(setConfigValue).toHaveBeenCalledWith(OPENROUTER_MODEL_KEY, 'moonshotai/kimi-k2')
  })
})

describe('getReasoningEffort', () => {
  it('returns the stored effort (trimmed) or null when unset', async () => {
    getConfigValue.mockResolvedValue('  high  ')
    expect(await getReasoningEffort()).toBe('high')
    expect(getConfigValue).toHaveBeenCalledWith(REASONING_EFFORT_KEY)

    _resetLlmSettingsCacheForTests()
    getConfigValue.mockResolvedValue(null)
    expect(await getReasoningEffort()).toBeNull()
  })

  it('saves the effort and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue('medium')
    expect(await getReasoningEffort()).toBe('medium')

    getConfigValue.mockResolvedValue('low')
    await setReasoningEffort('low')

    expect(await getReasoningEffort()).toBe('low')
    expect(setConfigValue).toHaveBeenCalledWith(REASONING_EFFORT_KEY, 'low')
  })
})

describe('getChannelSelection', () => {
  it('reads the provider and model stored for the channel', async () => {
    getConfigValue.mockImplementation(async key =>
      key === 'llm_channel_bots_provider' ? 'anthropic' : ' claude-haiku-5-5 '
    )

    expect(await getChannelSelection('bots')).toEqual({ provider: 'anthropic', model: 'claude-haiku-5-5' })
    expect(getConfigValue).toHaveBeenCalledTimes(2)
    expect(getConfigValue).toHaveBeenCalledWith('llm_channel_bots_provider')
    expect(getConfigValue).toHaveBeenCalledWith('llm_channel_bots_model')
  })

  it('returns nulls when the channel has no override', async () => {
    getConfigValue.mockResolvedValue(null)

    expect(await getChannelSelection('mcp')).toEqual({ provider: null, model: null })
  })

  it('saves each value under the channel and invalidates its cache, an empty one clearing the override', async () => {
    getConfigValue.mockResolvedValue('anthropic')
    expect((await getChannelSelection('review')).provider).toBe('anthropic')

    getConfigValue.mockResolvedValue('')
    await setChannelProvider('review', '')
    await setChannelModel('review', 'gpt-6-luna')

    expect(await getChannelSelection('review')).toEqual({ provider: null, model: null })
    expect(setConfigValue).toHaveBeenCalledWith('llm_channel_review_provider', '')
    expect(setConfigValue).toHaveBeenCalledWith('llm_channel_review_model', 'gpt-6-luna')
  })
})

describe('the settings cache', () => {
  it('keeps one entry per key so saving one value does not evict the others', async () => {
    getConfigValue.mockImplementation(async key => (key === OPENAI_API_KEY_KEY ? encryptSecret('sk-abc') : 'gpt-4o'))

    expect(await getOpenAIApiKey()).toBe('sk-abc')
    expect(await getOpenAIModel()).toBe('gpt-4o')
    expect(getConfigValue).toHaveBeenCalledTimes(2)

    await setOpenAIModel('gpt-5.2')
    getConfigValue.mockResolvedValue('gpt-5.2')

    expect(await getOpenAIModel()).toBe('gpt-5.2')
    expect(await getOpenAIApiKey()).toBe('sk-abc')
    expect(getConfigValue).toHaveBeenCalledTimes(3)
  })
})
