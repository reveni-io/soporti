import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminVoice from './AdminVoice.jsx'

const VOICES = ['alloy', 'ash', 'cedar']
const UPDATED_AT = '2026-12-08T17:00:00.000Z'

function settings(overrides = {}) {
  return {
    enabled: true,
    configured: true,
    supported: true,
    voice: 'ash',
    voices: VOICES,
    avatar: null,
    maxAvatarMb: 20,
    ...overrides,
  }
}

function okResponse(body) {
  return { ok: true, status: 200, json: async () => body }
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

  it('reports whether voice mode is ready and which voice reads the answers', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse(settings()))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByRole('combobox', { name: 'Voice' })).toHaveValue('ash')
    expect(screen.getByRole('option', { name: 'Cedar' })).toBeInTheDocument()
    expect(screen.getByText('on')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Voice mode/ })).toBeChecked()
    expect(screen.getByText('no avatar')).toBeInTheDocument()
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/admin/config/voice')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('says it is off until an admin turns it on', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse(settings({ enabled: false })))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('off')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Voice mode/ })).not.toBeChecked()
  })

  it('turns voice mode on with an explicit save', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse(settings({ enabled: false })))
      .mockResolvedValueOnce(okResponse({ enabled: true }))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /Voice mode/ }))
    expect(global.fetch).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('on')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toBe('/api/admin/config/voice/enabled')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ enabled: true })
  })

  it('asks for an OpenAI key when voice mode is on without one', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse(settings({ configured: false })))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('needs an OpenAI API key')).toBeInTheDocument()
  })

  it('says the server needs a newer Node.js when it cannot read answers aloud', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse(settings({ supported: false })))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('needs Node.js 22 or later on the server')).toBeInTheDocument()
  })

  it('saves another voice', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse(settings()))
      .mockResolvedValueOnce(okResponse({ voice: 'cedar' }))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Voice' }), 'cedar')
    await userEvent.click(screen.getByRole('button', { name: 'Save voice' }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toBe('/api/admin/config/voice/voice')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ voice: 'cedar' })
  })

  it('uploads an avatar as binary glTF', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse(settings()))
      .mockResolvedValueOnce(okResponse({ avatar: { bytes: 5 * 1024 * 1024, updatedAt: UPDATED_AT } }))
    const file = glbFile()

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), file)

    expect(await screen.findByText('uploaded')).toBeInTheDocument()
    expect(screen.getByText(/5\.0 MB/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replace avatar' })).toBeInTheDocument()
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toBe('/api/admin/config/voice/avatar')
    expect(options.method).toBe('PUT')
    expect(options.headers['Content-Type']).toBe('model/gltf-binary')
    expect(options.body).toBe(file)
  })

  it('refuses a file that is not a glb or is too large before uploading', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse(settings()))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), glbFile({ name: 'cto.fbx' }), { applyAccept: false })
    expect(await screen.findByText('Choose a .glb file.')).toBeInTheDocument()

    await userEvent.upload(screen.getByLabelText('Avatar file'), glbFile({ size: 21 * 1024 * 1024 }))
    expect(await screen.findByText('The avatar is too large (max 20 MB).')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('removes the avatar', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse(settings({ avatar: { bytes: 2048, updatedAt: UPDATED_AT } })))
      .mockResolvedValueOnce(okResponse({ avatar: null }))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(screen.getByText('no avatar')).toBeInTheDocument())
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toBe('/api/admin/config/voice/avatar')
    expect(options.method).toBe('DELETE')
  })

  it('logs out when the session expired during an upload', async () => {
    const onLogout = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse(settings()))
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    render(<AdminVoice token="tok" onLogout={onLogout} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), glbFile())

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })

  it('ignores a cancelled file picker', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse(settings()))

    render(<AdminVoice token="tok" onLogout={vi.fn()} />)
    await screen.findByText('no avatar')
    await userEvent.upload(screen.getByLabelText('Avatar file'), [])

    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})
