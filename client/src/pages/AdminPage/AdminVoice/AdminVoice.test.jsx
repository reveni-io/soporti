import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminVoice from './AdminVoice.jsx'

const UPDATED_AT = '2026-12-08T17:00:00.000Z'
const SETTINGS_URL = '/api/admin/config/voice'
const VOICES_URL = '/api/admin/config/voice/voices'
const OPENAI_PAGE = {
  voices: [
    { id: 'ash', name: 'Ash', description: '', language: null },
    { id: 'cedar', name: 'Cedar', description: '', language: null },
  ],
  nextCursor: null,
}
const CARTESIA_PAGE = {
  voices: [
    { id: 'voice-clara', name: 'Clara', description: 'Calm and clear', language: 'en' },
    { id: 'voice-mateo', name: 'Mateo', description: 'Deep and steady', language: 'es' },
  ],
  nextCursor: null,
}
const CLARA = { id: 'voice-clara', name: 'Clara', language: 'en' }

function settings(overrides = {}) {
  return {
    enabled: true,
    configured: true,
    listeningConfigured: true,
    speechConfigured: true,
    supported: true,
    provider: 'openai',
    providers: [
      { id: 'openai', label: 'OpenAI' },
      { id: 'cartesia', label: 'Cartesia' },
    ],
    voice: 'ash',
    cartesia: { keyConfigured: false, voice: null, voiceMissing: false },
    avatar: null,
    maxAvatarMb: 20,
    ...overrides,
  }
}

function cartesiaSettings(cartesia = {}) {
  return settings({
    provider: 'cartesia',
    cartesia: { keyConfigured: true, voice: CLARA, voiceMissing: false, ...cartesia },
  })
}

function okResponse(body) {
  return { ok: true, status: 200, json: async () => body }
}

function apiFetch(routes) {
  return vi.fn(async (url, options = {}) => {
    const key = `${options.method ?? 'GET'} ${url.split('?')[0]}`
    const route = routes[key]
    if (!route) throw new Error(`Unexpected request: ${key}`)

    return okResponse(typeof route === 'function' ? route(url, options) : route)
  })
}

function requestsTo(method, path) {
  return global.fetch.mock.calls.filter(([url, options = {}]) => {
    return (options.method ?? 'GET') === method && url.split('?')[0] === path
  })
}

function glbFile({ name = 'cto.glb', size = 1024 } = {}) {
  const file = new File(['glTF'], name, { type: '' })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('AdminVoice', () => {
  it('shows an error when the settings fail to load', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('Failed to load the voice settings')).toBeInTheDocument()
  })

  it('shows the provider, the voice in use among the voices it offers, and that voice mode is on', async () => {
    global.fetch = apiFetch({ [`GET ${SETTINGS_URL}`]: settings(), [`GET ${VOICES_URL}`]: OPENAI_PAGE })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByRole('button', { name: 'Listen to Cedar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^OpenAI/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^Cartesia/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/^In use:/)).toHaveTextContent('In use: Ash')
    expect(screen.queryByRole('combobox', { name: 'Language' })).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Cartesia API key/)).not.toBeInTheDocument()
    expect(screen.getByText('on')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Voice mode/ })).toBeChecked()
    expect(screen.getByText('no avatar')).toBeInTheDocument()
    const [url, options] = requestsTo('GET', VOICES_URL)[0]
    expect(url).toBe('/api/admin/config/voice/voices?provider=openai')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('says it is off until an admin turns it on', async () => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: settings({ enabled: false }),
      [`GET ${VOICES_URL}`]: OPENAI_PAGE,
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('off')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Voice mode/ })).not.toBeChecked()
  })

  it('turns voice mode on with an explicit save', async () => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: settings({ enabled: false }),
      [`GET ${VOICES_URL}`]: OPENAI_PAGE,
      [`PUT ${SETTINGS_URL}/enabled`]: { enabled: true },
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /Voice mode/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('on')).toBeInTheDocument()
    const saves = requestsTo('PUT', `${SETTINGS_URL}/enabled`)
    expect(saves).toHaveLength(1)
    expect(JSON.parse(saves[0][1].body)).toEqual({ enabled: true })
  })

  it.each([
    [{ listeningConfigured: false, configured: false }, 'needs an OpenAI API key to listen'],
    [{ speechConfigured: false, configured: false }, 'needs an OpenAI API key'],
    [{ supported: false }, 'needs Node.js 22 or later on the server'],
  ])('says what voice mode is missing with OpenAI (%o)', async (overrides, status) => {
    global.fetch = apiFetch({ [`GET ${SETTINGS_URL}`]: settings(overrides), [`GET ${VOICES_URL}`]: OPENAI_PAGE })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText(status)).toBeInTheDocument()
  })

  it.each([
    [{ keyConfigured: false, voice: null }, 'needs a Cartesia API key'],
    [{ keyConfigured: true, voice: null }, 'needs a Cartesia voice'],
  ])('says what voice mode is missing with Cartesia (%o)', async (cartesia, status) => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: { ...cartesiaSettings(cartesia), speechConfigured: false, configured: false },
      [`GET ${VOICES_URL}`]: CARTESIA_PAGE,
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText(status)).toBeInTheDocument()
  })

  it('reads the answers with another OpenAI voice', async () => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: settings(),
      [`GET ${VOICES_URL}`]: OPENAI_PAGE,
      [`PUT ${SETTINGS_URL}/voice`]: { voice: 'cedar' },
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByRole('button', { name: 'Listen to Cedar' })
    const cedar = screen.getByRole('listitem', { name: 'Cedar' })
    await userEvent.click(within(cedar).getByRole('button', { name: 'Use' }))

    await waitFor(() => expect(screen.getByText(/^In use:/)).toHaveTextContent('In use: Cedar'))
    expect(within(cedar).getByRole('button', { name: 'In use' })).toHaveAttribute('aria-pressed', 'true')
    const saves = requestsTo('PUT', `${SETTINGS_URL}/voice`)
    expect(saves).toHaveLength(1)
    expect(JSON.parse(saves[0][1].body)).toEqual({ voice: 'cedar' })
  })

  it('switches to Cartesia and then asks for its key before listing its voices', async () => {
    let provider = 'openai'

    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: () => settings({ provider }),
      [`GET ${VOICES_URL}`]: OPENAI_PAGE,
      [`PUT ${SETTINGS_URL}/provider`]: (_url, options) => {
        provider = JSON.parse(options.body).provider
        return { provider }
      },
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByRole('button', { name: 'Listen to Cedar' })
    await userEvent.click(screen.getByRole('button', { name: /^Cartesia/ }))

    expect(await screen.findByText('Save the Cartesia API key to browse its voices.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Cartesia/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByPlaceholderText('Cartesia API key (sk_car_…)')).toBeInTheDocument()
    expect(screen.getByText('not saved')).toBeInTheDocument()
    expect(screen.getByText('none yet')).toBeInTheDocument()
    const saves = requestsTo('PUT', `${SETTINGS_URL}/provider`)
    expect(saves).toHaveLength(1)
    expect(JSON.parse(saves[0][1].body)).toEqual({ provider: 'cartesia' })
    const listings = requestsTo('GET', VOICES_URL)
    expect(listings).toHaveLength(1)
    expect(listings[0][0]).toBe('/api/admin/config/voice/voices?provider=openai')
  })

  it('does not save the provider that is already in use', async () => {
    global.fetch = apiFetch({ [`GET ${SETTINGS_URL}`]: settings(), [`GET ${VOICES_URL}`]: OPENAI_PAGE })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: /^OpenAI/ }))

    expect(requestsTo('PUT', `${SETTINGS_URL}/provider`)).toHaveLength(0)
  })

  it('shows why the provider could not be saved', async () => {
    global.fetch = vi.fn(async (url, options = {}) => {
      if (options.method === 'PUT') return { ok: false, status: 500, json: async () => ({ error: 'Failed to save.' }) }
      return okResponse(url.startsWith(VOICES_URL) ? OPENAI_PAGE : settings())
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: /^Cartesia/ }))

    expect(await screen.findByText('Failed to save.')).toBeInTheDocument()
  })

  it('saves the Cartesia key and then lists its voices', async () => {
    let keyConfigured = false

    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: () => cartesiaSettings({ keyConfigured, voice: null }),
      [`GET ${VOICES_URL}`]: CARTESIA_PAGE,
      [`PUT ${SETTINGS_URL}/cartesia/key`]: () => {
        keyConfigured = true
        return { keyConfigured }
      },
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.type(await screen.findByPlaceholderText('Cartesia API key (sk_car_…)'), 'sk_car_new')
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }))

    expect(await screen.findByRole('button', { name: 'Listen to Mateo' })).toBeInTheDocument()
    expect(screen.getByText('saved')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replace key' })).toBeInTheDocument()
    const saves = requestsTo('PUT', `${SETTINGS_URL}/cartesia/key`)
    expect(saves).toHaveLength(1)
    expect(JSON.parse(saves[0][1].body)).toEqual({ key: 'sk_car_new' })
  })

  it('removes the Cartesia key', async () => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: cartesiaSettings(),
      [`GET ${VOICES_URL}`]: CARTESIA_PAGE,
      [`PUT ${SETTINGS_URL}/cartesia/key`]: { keyConfigured: false },
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByRole('button', { name: 'Listen to Mateo' })
    await userEvent.click(screen.getByRole('button', { name: 'Remove key' }))

    await waitFor(() => expect(requestsTo('PUT', `${SETTINGS_URL}/cartesia/key`)).toHaveLength(1))
    expect(JSON.parse(requestsTo('PUT', `${SETTINGS_URL}/cartesia/key`)[0][1].body)).toEqual({ key: '' })
  })

  it('lists Cartesia voices by language and saves the one chosen', async () => {
    let voice = CLARA

    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: () => cartesiaSettings({ voice }),
      [`GET ${VOICES_URL}`]: CARTESIA_PAGE,
      [`PUT ${SETTINGS_URL}/cartesia/voice`]: () => {
        voice = { id: 'voice-mateo', name: 'Mateo', language: 'es' }
        return { voice }
      },
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    expect(await screen.findByText('English. Calm and clear')).toBeInTheDocument()
    expect(screen.getByText('Spanish. Deep and steady')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es')
    await waitFor(() => expect(requestsTo('GET', VOICES_URL)).toHaveLength(2))
    const mateo = screen.getByRole('listitem', { name: 'Mateo' })
    await userEvent.click(within(mateo).getByRole('button', { name: 'Use' }))

    await waitFor(() => expect(screen.getByText(/^In use:/)).toHaveTextContent('In use: Mateo'))
    expect(requestsTo('GET', VOICES_URL)[1][0]).toBe('/api/admin/config/voice/voices?provider=cartesia&language=es')
    const saves = requestsTo('PUT', `${SETTINGS_URL}/cartesia/voice`)
    expect(saves).toHaveLength(1)
    expect(JSON.parse(saves[0][1].body)).toEqual({ id: 'voice-mateo' })
  })

  it('warns when Cartesia no longer has the voice in use', async () => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: cartesiaSettings({ voiceMissing: true }),
      [`GET ${VOICES_URL}`]: CARTESIA_PAGE,
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('Cartesia no longer has Clara: choose another voice.')).toBeInTheDocument()
  })

  it('uploads an avatar as binary glTF', async () => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: settings(),
      [`GET ${VOICES_URL}`]: OPENAI_PAGE,
      [`PUT ${SETTINGS_URL}/avatar`]: { avatar: { bytes: 5 * 1024 * 1024, updatedAt: UPDATED_AT } },
    })
    const file = glbFile()

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), file)

    expect(await screen.findByText('uploaded')).toBeInTheDocument()
    expect(screen.getByText(/5\.0 MB/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replace avatar' })).toBeInTheDocument()
    const uploads = requestsTo('PUT', `${SETTINGS_URL}/avatar`)
    expect(uploads).toHaveLength(1)
    expect(uploads[0][1].headers['Content-Type']).toBe('model/gltf-binary')
    expect(uploads[0][1].body).toBe(file)
  })

  it('refuses a file that is not a glb or is too large before uploading', async () => {
    global.fetch = apiFetch({ [`GET ${SETTINGS_URL}`]: settings(), [`GET ${VOICES_URL}`]: OPENAI_PAGE })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), glbFile({ name: 'cto.fbx' }), { applyAccept: false })
    expect(await screen.findByText('Choose a .glb file.')).toBeInTheDocument()

    await userEvent.upload(screen.getByLabelText('Avatar file'), glbFile({ size: 21 * 1024 * 1024 }))
    expect(await screen.findByText('The avatar is too large (max 20 MB).')).toBeInTheDocument()
    expect(requestsTo('PUT', `${SETTINGS_URL}/avatar`)).toHaveLength(0)
  })

  it('removes the avatar', async () => {
    global.fetch = apiFetch({
      [`GET ${SETTINGS_URL}`]: settings({ avatar: { bytes: 2048, updatedAt: UPDATED_AT } }),
      [`GET ${VOICES_URL}`]: OPENAI_PAGE,
      [`DELETE ${SETTINGS_URL}/avatar`]: { avatar: null },
    })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(screen.getByText('no avatar')).toBeInTheDocument())
    expect(requestsTo('DELETE', `${SETTINGS_URL}/avatar`)).toHaveLength(1)
  })

  it('logs out when the session expired during an upload', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn(async (url, options = {}) => {
      if (options.method === 'PUT') return { ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) }
      return okResponse(url.startsWith(VOICES_URL) ? OPENAI_PAGE : settings())
    })

    render(<AdminVoice token="tok" onLogout={onLogout} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), glbFile())

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })

  it('ignores a cancelled file picker', async () => {
    global.fetch = apiFetch({ [`GET ${SETTINGS_URL}`]: settings(), [`GET ${VOICES_URL}`]: OPENAI_PAGE })

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), [])

    expect(requestsTo('PUT', `${SETTINGS_URL}/avatar`)).toHaveLength(0)
  })
})
