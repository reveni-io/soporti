import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const {
  getCartesiaApiKey,
  getCartesiaVoice,
  getSpeechProviderId,
  isCartesiaConfigured,
  setCartesiaVoice,
  getVoice,
  isVoiceEnabled,
  parseCartesiaApiKey,
  setCartesiaApiKey,
  setSpeechProviderId,
  parseVoice,
  parseVoiceEnabled,
  setVoice,
  setVoiceEnabled,
  _resetVoiceSettingsCacheForTests,
} = await import('./settings.js')
const { encryptSecret } = await import('../auth/secret-cipher.js')

let stored = {}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  _resetVoiceSettingsCacheForTests()
  stored = {}
  getConfigValue.mockImplementation(async key => stored[key] ?? null)
  setConfigValue.mockImplementation(async (key, value) => {
    stored[key] = value
  })
})

afterEach(() => {
  vi.restoreAllMocks()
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

describe('speech provider', () => {
  it('has none stored until an admin picks one', async () => {
    expect(await getSpeechProviderId()).toBeNull()
  })

  it('reads the new provider right after saving it', async () => {
    await getSpeechProviderId()
    await setSpeechProviderId('cartesia')

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('voice_speech_provider', 'cartesia')
    expect(await getSpeechProviderId()).toBe('cartesia')
  })
})

describe('parseCartesiaApiKey', () => {
  it('trims the key', () => {
    expect(parseCartesiaApiKey('  sk_car_abc  ')).toEqual({ value: 'sk_car_abc' })
  })

  it('accepts an empty key, which removes the stored one', () => {
    expect(parseCartesiaApiKey('')).toEqual({ value: '' })
  })

  it('rejects anything that is not a string', () => {
    expect(parseCartesiaApiKey(42)).toEqual({ error: '"key" must be a string.' })
  })

  it('rejects a key longer than any real one', () => {
    expect(parseCartesiaApiKey('k'.repeat(201))).toEqual({ error: 'The key is too long (max 200 characters).' })
  })
})

describe('Cartesia API key', () => {
  it('stores the key encrypted, never in plain text', async () => {
    await setCartesiaApiKey('sk_car_secret123')

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    const [key, value] = setConfigValue.mock.calls[0]
    expect(key).toBe('voice_cartesia_api_key')
    expect(value).toMatch(/^v1:/)
    expect(value).not.toContain('sk_car_secret123')
  })

  it('reads back the key it stored', async () => {
    await setCartesiaApiKey('sk_car_secret123')

    expect(await getCartesiaApiKey()).toBe('sk_car_secret123')
  })

  it('reads the new key right after replacing a cached one', async () => {
    stored = { voice_cartesia_api_key: encryptSecret('sk_car_old') }
    expect(await getCartesiaApiKey()).toBe('sk_car_old')

    await setCartesiaApiKey('sk_car_new')

    expect(await getCartesiaApiKey()).toBe('sk_car_new')
  })

  it('removes the key when it is saved empty', async () => {
    await setCartesiaApiKey('sk_car_secret123')
    await setCartesiaApiKey('')

    expect(stored.voice_cartesia_api_key).toBe('')
    expect(await getCartesiaApiKey()).toBeNull()
  })

  it('counts a key it cannot decrypt as not configured', async () => {
    stored = { voice_cartesia_api_key: 'v1:not:really-encrypted' }

    expect(await getCartesiaApiKey()).toBeNull()
    expect(await isCartesiaConfigured()).toBe(false)
  })

  it('is configured once a key is saved', async () => {
    expect(await isCartesiaConfigured()).toBe(false)

    await setCartesiaApiKey('sk_car_secret123')

    expect(await isCartesiaConfigured()).toBe(true)
  })

  it('counts a key stored in plain text as not configured', async () => {
    stored = { voice_cartesia_api_key: 'sk_car_plaintext' }

    expect(await getCartesiaApiKey()).toBeNull()
  })
})

describe('getCartesiaVoice', () => {
  it('returns the stored voice with its name and language', async () => {
    stored = { voice_cartesia_voice: { id: 'voice-1', name: 'Clara', language: 'en' } }

    expect(await getCartesiaVoice()).toEqual({ id: 'voice-1', name: 'Clara', language: 'en' })
  })

  it('returns null while no voice has been chosen', async () => {
    expect(await getCartesiaVoice()).toBeNull()
  })

  it('reads the new voice right after saving it', async () => {
    await getCartesiaVoice()
    await setCartesiaVoice({ id: 'voice-mateo', name: 'Mateo', language: 'es' })

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('voice_cartesia_voice', {
      id: 'voice-mateo',
      name: 'Mateo',
      language: 'es',
    })
    expect(await getCartesiaVoice()).toEqual({ id: 'voice-mateo', name: 'Mateo', language: 'es' })
  })

  it('ignores a stored value that is not a voice', async () => {
    stored = { voice_cartesia_voice: 'voice-1' }

    expect(await getCartesiaVoice()).toBeNull()
  })
})
