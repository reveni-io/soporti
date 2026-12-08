import { describe, it, expect, vi, beforeEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const getOpenAIApiKey = vi.fn()
vi.mock('../llm/settings.js', () => ({ getOpenAIApiKey }))

const isReadAloudSupported = vi.fn()
vi.mock('./realtime-speech.js', () => ({ isReadAloudSupported }))

const {
  getVoice,
  hasSpeechCredentials,
  isVoiceAvailable,
  isVoiceEnabled,
  parseVoice,
  parseVoiceEnabled,
  setVoice,
  setVoiceEnabled,
  _resetVoiceSettingsCacheForTests,
} = await import('./settings.js')

let stored = {}

beforeEach(() => {
  vi.clearAllMocks()
  _resetVoiceSettingsCacheForTests()
  stored = {}
  getConfigValue.mockImplementation(async key => stored[key] ?? null)
  setConfigValue.mockImplementation(async (key, value) => {
    stored[key] = value
  })
})

describe('parseVoice', () => {
  it('accepts a supported voice', () => {
    expect(parseVoice('cedar')).toEqual({ value: 'cedar' })
  })

  it('rejects the voices the realtime model does not have', () => {
    expect(parseVoice('onyx')).toEqual({ error: 'That is not a supported voice.' })
  })

  it('rejects an unknown voice', () => {
    expect(parseVoice('darth')).toEqual({ error: 'That is not a supported voice.' })
  })
})

describe('parseVoiceEnabled', () => {
  it('accepts a boolean', () => {
    expect(parseVoiceEnabled(false)).toEqual({ value: false })
  })

  it('rejects anything else', () => {
    expect(parseVoiceEnabled('yes')).toEqual({ error: '"enabled" must be a boolean.' })
  })
})

describe('getVoice', () => {
  it('returns the stored voice', async () => {
    stored = { voice_tts_voice: 'coral' }

    expect(await getVoice()).toBe('coral')
  })

  it('falls back to the default voice when the stored one is no longer offered', async () => {
    stored = { voice_tts_voice: 'nova' }

    expect(await getVoice()).toBe('ash')
  })

  it('reads the database once while the cached value is fresh', async () => {
    await getVoice()
    await getVoice()

    expect(getConfigValue).toHaveBeenCalledTimes(1)
  })

  it('reads the new value right after saving one', async () => {
    await getVoice()
    await setVoice('verse')

    expect(setConfigValue).toHaveBeenCalledWith('voice_tts_voice', 'verse')
    expect(await getVoice()).toBe('verse')
  })
})

describe('voice mode switch', () => {
  it('is off until an admin turns it on', async () => {
    expect(await isVoiceEnabled()).toBe(false)

    await setVoiceEnabled(true)

    expect(setConfigValue).toHaveBeenCalledWith('voice_enabled', true)
    expect(await isVoiceEnabled()).toBe(true)
  })
})

describe('availability', () => {
  it('needs an OpenAI API key for speech', async () => {
    expect(await hasSpeechCredentials()).toBe(false)

    getOpenAIApiKey.mockResolvedValue('sk-test')

    expect(await hasSpeechCredentials()).toBe(true)
  })

  it('is available only when it is on, there is an OpenAI API key and the server can read aloud', async () => {
    isReadAloudSupported.mockReturnValue(true)
    getOpenAIApiKey.mockResolvedValue('sk-test')
    expect(await isVoiceAvailable()).toBe(false)

    await setVoiceEnabled(true)
    expect(await isVoiceAvailable()).toBe(true)

    isReadAloudSupported.mockReturnValue(false)
    expect(await isVoiceAvailable()).toBe(false)

    isReadAloudSupported.mockReturnValue(true)
    getOpenAIApiKey.mockResolvedValue(null)
    expect(await isVoiceAvailable()).toBe(false)
  })
})
