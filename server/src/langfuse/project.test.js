import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getLangfuseConfig = vi.fn()
vi.mock('./settings.js', async importOriginal => ({ ...(await importOriginal()), getLangfuseConfig }))

const { getLangfuseSessionUrl, _resetLangfuseProjectForTests } = await import('./project.js')

const CONFIG = {
  publicKey: 'pk-lf-acme',
  secretKey: 'sk-lf-acme',
  host: 'https://cloud.langfuse.com',
  metadataOnly: false,
}
const SESSION = 'acme/shop#1284'
const SESSION_URL = 'https://cloud.langfuse.com/project/proj-acme/sessions/acme%2Fshop%231284'
const NOW = new Date('2027-01-02T10:00:00Z')
const PROJECTS_URL = 'https://cloud.langfuse.com/api/public/projects'

function askedUrls() {
  return global.fetch.mock.calls.map(([url]) => url)
}

function answer(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  _resetLangfuseProjectForTests()
  getLangfuseConfig.mockReset().mockResolvedValue(CONFIG)
  global.fetch = vi.fn().mockResolvedValue(answer({ data: [{ id: 'proj-acme', name: 'Soporti' }] }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('getLangfuseSessionUrl', () => {
  it('links to the session of the pull request in the project of the stored keys, with the whole session id encoded', async () => {
    const url = await getLangfuseSessionUrl(SESSION)

    expect(url).toBe(SESSION_URL)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(
      PROJECTS_URL,
      expect.objectContaining({
        headers: { Authorization: `Basic ${Buffer.from('pk-lf-acme:sk-lf-acme').toString('base64')}` },
        signal: expect.any(AbortSignal),
      })
    )
    expect(url).not.toContain('pk-lf-acme')
    expect(url).not.toContain('sk-lf-acme')
  })

  it('has no link and asks nothing when Langfuse is not configured', async () => {
    getLangfuseConfig.mockResolvedValue({ ...CONFIG, secretKey: null })

    expect(await getLangfuseSessionUrl(SESSION)).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('asks Langfuse once for the same host and keys', async () => {
    await getLangfuseSessionUrl(SESSION)
    vi.setSystemTime(new Date(NOW.getTime() + 24 * 60 * 60_000))

    expect(await getLangfuseSessionUrl('acme/shop#1285')).toBe(
      'https://cloud.langfuse.com/project/proj-acme/sessions/acme%2Fshop%231285'
    )
    expect(askedUrls()).toEqual([PROJECTS_URL])
  })

  it.each([
    ['host', { host: 'https://langfuse.acme.dev' }, 'https://langfuse.acme.dev/api/public/projects'],
    ['public key', { publicKey: 'pk-lf-other' }, 'https://cloud.langfuse.com/api/public/projects'],
    ['secret key', { secretKey: 'sk-lf-other' }, 'https://cloud.langfuse.com/api/public/projects'],
  ])('asks again once the %s changes', async (_label, change, asked) => {
    await getLangfuseSessionUrl(SESSION)
    getLangfuseConfig.mockResolvedValue({ ...CONFIG, ...change })

    await getLangfuseSessionUrl(SESSION)

    expect(askedUrls()).toEqual([PROJECTS_URL, asked])
  })

  it.each([
    ['answers with an error', () => Promise.resolve(answer({ message: 'Unauthorized' }, 401))],
    ['does not answer', () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))],
    ['has no project for the keys', () => Promise.resolve(answer({ data: [] }))],
  ])('has no link when Langfuse %s, and waits a minute before asking again', async (_label, respond) => {
    global.fetch.mockImplementation(respond)

    expect(await getLangfuseSessionUrl(SESSION)).toBeNull()

    vi.setSystemTime(new Date(NOW.getTime() + 59_000))

    expect(await getLangfuseSessionUrl(SESSION)).toBeNull()
    expect(askedUrls()).toEqual([PROJECTS_URL])

    global.fetch.mockResolvedValue(answer({ data: [{ id: 'proj-acme' }] }))
    vi.setSystemTime(new Date(NOW.getTime() + 60_000))

    expect(await getLangfuseSessionUrl(SESSION)).toBe(SESSION_URL)
    expect(askedUrls()).toEqual([PROJECTS_URL, PROJECTS_URL])
  })

  it('asks Langfuse once while a lookup is still on its way', async () => {
    const urls = await Promise.all([getLangfuseSessionUrl(SESSION), getLangfuseSessionUrl(SESSION)])

    expect(urls).toEqual([SESSION_URL, SESSION_URL])
    expect(askedUrls()).toEqual([PROJECTS_URL])
  })

  it('logs why the lookup failed without the keys', async () => {
    global.fetch.mockResolvedValue(answer({}, 503))

    await getLangfuseSessionUrl(SESSION)

    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith('Failed to look up the Langfuse project:', 'Langfuse answered 503.')
  })
})
