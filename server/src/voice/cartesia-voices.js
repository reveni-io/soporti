import { cartesiaHeaders, cartesiaRequest } from './cartesia-api.js'

const VOICES_PATH = '/voices'
const PAGE_SIZE = 20
const PREVIEW_EXPAND = 'expand[]=preview_file_url'
const LIST_ACTION = 'list the voices'
const FIND_ACTION = 'look up the voice'
const NOT_FOUND = 404
const CARTESIA_DOMAIN = 'cartesia.ai'
const HTTPS = 'https:'
const MANUAL_REDIRECT = 'manual'
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const AUDIO_TYPE_RE = /^audio\//
const MAX_PREVIEW_BYTES = 5 * 1024 * 1024

function toVoice(voice) {
  return {
    id: voice.id,
    name: voice.name,
    description: voice.description ?? '',
    language: voice.language ?? null,
  }
}

function listQuery({ query, language, cursor }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) })

  if (query) params.set('q', query)
  if (language) params.set('language', language)
  if (cursor) params.set('starting_after', cursor)

  return params.toString()
}

export async function listCartesiaVoices({ apiKey, query, language, cursor }) {
  const response = await cartesiaRequest(`${VOICES_PATH}?${listQuery({ query, language, cursor })}`, {
    apiKey,
    action: LIST_ACTION,
  })
  const page = await response.json()

  return { voices: (page.data ?? []).map(toVoice), nextCursor: page.has_more ? (page.next_page ?? null) : null }
}

export async function findCartesiaVoice({ apiKey, voiceId, signal }) {
  try {
    const path = `${VOICES_PATH}/${encodeURIComponent(voiceId)}?${PREVIEW_EXPAND}`
    const response = await cartesiaRequest(path, { apiKey, action: FIND_ACTION, signal })
    const voice = await response.json()

    return { ...toVoice(voice), previewUrl: voice.preview_file_url ?? null }
  } catch (err) {
    if (err.upstreamStatus === NOT_FOUND) return null
    throw err
  }
}

function isCartesiaHost(url) {
  return url.hostname === CARTESIA_DOMAIN || url.hostname.endsWith(`.${CARTESIA_DOMAIN}`)
}

function httpsUrl(value, base) {
  try {
    const url = new URL(value, base)

    return url.protocol === HTTPS ? url : null
  } catch {
    return null
  }
}

async function followRedirect(response, from, signal) {
  if (!REDIRECT_STATUSES.has(response.status)) return response

  const location = response.headers.get('location')
  const target = location && httpsUrl(location, from)

  if (!target || !isCartesiaHost(target)) return null

  return fetch(target, { redirect: MANUAL_REDIRECT, signal })
}

function isAudio(response) {
  const length = Number(response.headers.get('content-length') ?? 0)

  return response.ok && AUDIO_TYPE_RE.test(response.headers.get('content-type') ?? '') && length <= MAX_PREVIEW_BYTES
}

async function readCapped(body) {
  const chunks = []
  let size = 0

  for await (const chunk of body) {
    size += chunk.length
    if (size > MAX_PREVIEW_BYTES) return null
    chunks.push(chunk)
  }

  return Buffer.concat(chunks)
}

async function downloadAudio(url, { apiKey, signal }) {
  const first = await fetch(url, { headers: cartesiaHeaders(apiKey), redirect: MANUAL_REDIRECT, signal })
  const response = await followRedirect(first, url, signal)

  if (!response?.body || !isAudio(response)) return null

  const audio = await readCapped(response.body)

  return audio && { audio, contentType: response.headers.get('content-type') }
}

export async function downloadCartesiaPreview({ apiKey, previewUrl, signal }) {
  const url = httpsUrl(previewUrl)

  if (!url || !isCartesiaHost(url)) return null

  try {
    return await downloadAudio(url, { apiKey, signal })
  } catch (err) {
    if (signal?.aborted) throw err
    console.error('Failed to download the Cartesia voice sample:', err)
    return null
  }
}
