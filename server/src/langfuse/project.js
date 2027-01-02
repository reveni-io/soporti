import { getLangfuseConfig, isLangfuseConfigured } from './settings.js'

const PROJECTS_PATH = '/api/public/projects'
const LOOKUP_TIMEOUT_MS = 3000
const FAILURE_MEMORY_MS = 60_000
const NO_PROJECT_ERROR = 'Langfuse returned no project for these keys.'

let remembered = null

function isRemembered(config) {
  if (!remembered || remembered.expiresAt <= Date.now()) return false

  const { host, publicKey, secretKey } = remembered

  return host === config.host && publicKey === config.publicKey && secretKey === config.secretKey
}

async function fetchProjectId({ host, publicKey, secretKey }) {
  const credentials = Buffer.from(`${publicKey}:${secretKey}`).toString('base64')
  const res = await fetch(`${host}${PROJECTS_PATH}`, {
    headers: { Authorization: `Basic ${credentials}` },
    redirect: 'error',
    signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
  })

  if (!res.ok) throw new Error(`Langfuse answered ${res.status}.`)

  const { data } = await res.json()
  const projectId = data?.[0]?.id

  if (typeof projectId !== 'string' || projectId === '') throw new Error(NO_PROJECT_ERROR)

  return projectId
}

function rememberLookup(config) {
  const { host, publicKey, secretKey } = config
  const entry = { host, publicKey, secretKey, expiresAt: Infinity }

  entry.projectId = fetchProjectId(config).catch(err => {
    console.error('Failed to look up the Langfuse project:', err.message)
    entry.expiresAt = Date.now() + FAILURE_MEMORY_MS

    return null
  })

  return entry
}

export async function getLangfuseSessionUrl(sessionId) {
  const config = await getLangfuseConfig()

  if (!isLangfuseConfigured(config)) return null
  if (!isRemembered(config)) remembered = rememberLookup(config)

  const projectId = await remembered.projectId

  if (!projectId) return null

  return `${config.host}/project/${encodeURIComponent(projectId)}/sessions/${encodeURIComponent(sessionId)}`
}

export function _resetLangfuseProjectForTests() {
  remembered = null
}
