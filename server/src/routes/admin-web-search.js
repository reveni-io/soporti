import { Router } from 'express'
import { getProvider, isKnownProvider, listProviders } from '../web-search/registry.js'
import {
  getWebSearchApiKey,
  getWebSearchProvider,
  setWebSearchApiKey,
  setWebSearchProvider,
} from '../web-search/settings.js'

const API_KEY_MAX_LENGTH = 300
const WHITESPACE_RE = /\s/

const router = Router()

function parseProvider(value) {
  if (typeof value !== 'string' || !isKnownProvider(value)) {
    return { error: 'That is not a supported web search provider.' }
  }

  return { value }
}

function parseApiKey(value) {
  if (typeof value !== 'string') return { error: '"apiKey" must be a string (empty to clear it).' }

  const trimmed = value.trim()
  if (trimmed.length > API_KEY_MAX_LENGTH || WHITESPACE_RE.test(trimmed)) {
    return { error: 'That does not look like a valid API key.' }
  }

  return { value: trimmed }
}

async function describeProvider(provider) {
  return { ...provider, apiKeyConfigured: Boolean(await getWebSearchApiKey(provider.id)) }
}

router.get('/', async (_req, res) => {
  try {
    const [stored, providers] = await Promise.all([
      getWebSearchProvider(),
      Promise.all(listProviders().map(describeProvider)),
    ])

    res.json({ provider: getProvider(stored).id, providers })
  } catch (err) {
    console.error('Failed to read the web search settings:', err)
    res.status(500).json({ error: 'Failed to read the web search settings.' })
  }
})

router.put('/provider', async (req, res) => {
  const { error, value } = parseProvider(req.body?.provider)
  if (error) return res.status(400).json({ error })

  try {
    await setWebSearchProvider(value)
    res.json({ provider: value })
  } catch (err) {
    console.error('Failed to save the web search provider:', err)
    res.status(500).json({ error: 'Failed to save the web search provider.' })
  }
})

router.put('/providers/:provider/api-key', async (req, res) => {
  if (!isKnownProvider(req.params.provider)) return res.status(404).json({ error: 'Web search provider not found.' })

  const { error, value } = parseApiKey(req.body?.apiKey)
  if (error) return res.status(400).json({ error })

  try {
    await setWebSearchApiKey(req.params.provider, value)
    res.json({ apiKeyConfigured: value.length > 0 })
  } catch (err) {
    console.error('Failed to save the web search API key:', err)
    res.status(500).json({ error: 'Failed to save the API key.' })
  }
})

export default router
