import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminLlm from './AdminLlm.jsx'

const PROVIDERS = [
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openrouter', label: 'OpenRouter' },
]
const EFFORT_LEVELS = ['low', 'medium', 'high']
const CHANNELS = [
  { id: 'chat', provider: '', model: '', configured: true },
  { id: 'bots', provider: '', model: '', configured: true },
  { id: 'mcp', provider: '', model: '', configured: true },
  { id: 'review', provider: '', model: '', configured: true },
]

beforeEach(() => {
  vi.restoreAllMocks()
})

function mockGet({
  provider = 'openai',
  openaiApiKeyConfigured = false,
  openaiModel = '',
  anthropicApiKeyConfigured = false,
  anthropicModel = '',
  openrouterApiKeyConfigured = false,
  openrouterModel = '',
  reasoningEffort = 'medium',
  channels = CHANNELS,
} = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      provider,
      providers: PROVIDERS,
      openaiApiKeyConfigured,
      openaiModel,
      anthropicApiKeyConfigured,
      anthropicModel,
      openrouterApiKeyConfigured,
      openrouterModel,
      reasoningEffort,
      reasoningEffortLevels: EFFORT_LEVELS,
      channels,
    }),
  }
}

describe('AdminLlm', () => {
  it('shows a loading state while the settings are being fetched', () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}))

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)

    expect(screen.getByText('Loading...')).toBeInTheDocument()
  })

  it('shows an error when the settings fail to load', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('Failed to load the LLM settings')).toBeInTheDocument()
  })

  it('preselects the active provider and offers every registered one', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ provider: 'anthropic' }))

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)

    const select = await screen.findByRole('combobox', { name: /active provider/i })
    expect(select).toHaveValue('anthropic')
    expect(
      within(select)
        .getAllByRole('option')
        .map(option => option.textContent)
    ).toEqual(['OpenAI', 'Anthropic', 'OpenRouter'])
  })

  it('does not switch the provider until save is pressed', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ provider: 'openai' }))
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const select = await screen.findByRole('combobox', { name: /active provider/i })

    await user.selectOptions(select, 'anthropic')

    expect(select).toHaveValue('anthropic')
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('keeps save disabled until the selection actually changes', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ provider: 'openai' }))
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const save = await screen.findByRole('button', { name: /save provider/i })

    expect(save).toBeDisabled()

    await user.selectOptions(screen.getByRole('combobox', { name: /active provider/i }), 'anthropic')

    expect(save).toBeEnabled()
  })

  it('saves the selected provider when save is pressed', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ provider: 'openai' }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ provider: 'anthropic' }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const select = await screen.findByRole('combobox', { name: /active provider/i })

    await user.selectOptions(select, 'anthropic')
    await user.click(screen.getByRole('button', { name: /save provider/i }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(select).toHaveValue('anthropic')
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/llm/provider')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ provider: 'anthropic' })
  })

  it('preselects the stored reasoning effort and offers every supported level', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ reasoningEffort: 'high' }))

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const select = await screen.findByRole('combobox', { name: /reasoning effort/i })

    expect(select).toHaveValue('high')
    expect(screen.getAllByRole('option').map(option => option.value)).toEqual(expect.arrayContaining(EFFORT_LEVELS))
  })

  it('does not change the reasoning effort until save is pressed', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ reasoningEffort: 'medium' }))
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const select = await screen.findByRole('combobox', { name: /reasoning effort/i })

    await user.selectOptions(select, 'low')

    expect(select).toHaveValue('low')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('saves the selected reasoning effort when save is pressed', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ reasoningEffort: 'medium' }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ effort: 'low' }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const select = await screen.findByRole('combobox', { name: /reasoning effort/i })

    await user.selectOptions(select, 'low')
    await user.click(screen.getByRole('button', { name: /save effort/i }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(select).toHaveValue('low')
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/llm/reasoning-effort')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ effort: 'low' })
  })

  it('surfaces a provider error from the server', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'That is not a supported LLM provider.' }),
      })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const select = await screen.findByRole('combobox', { name: /active provider/i })

    await user.selectOptions(select, 'anthropic')
    await user.click(screen.getByRole('button', { name: /save provider/i }))

    expect(await screen.findByText('That is not a supported LLM provider.')).toBeInTheDocument()
  })

  it('reports each provider key status separately and never renders a key', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      mockGet({
        openaiApiKeyConfigured: true,
        openaiModel: 'gpt-4o',
        anthropicApiKeyConfigured: false,
        anthropicModel: 'claude-opus-5',
      })
    )

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)

    await screen.findByDisplayValue('gpt-4o')
    expect(screen.getByDisplayValue('claude-opus-5')).toBeInTheDocument()
    const openaiKey = screen.getByRole('heading', { name: 'OpenAI API key' }).closest('section')
    const anthropicKey = screen.getByRole('heading', { name: 'Anthropic API key' }).closest('section')
    expect(within(openaiKey).getByText('configured')).toBeInTheDocument()
    expect(within(anthropicKey).getByText('not configured')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Paste a new key to replace it')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('sk-ant-...')).toBeInTheDocument()
  })

  it('saves a new openai key and clears the input (write-only)', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ apiKeyConfigured: true }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const input = await screen.findByPlaceholderText('sk-...')

    await user.type(input, 'sk-newkey')
    await user.click(screen.getByRole('button', { name: /save key/i }))

    await waitFor(() => expect(input).toHaveValue(''))
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/openai/api-key')
    expect(JSON.parse(options.body)).toEqual({ apiKey: 'sk-newkey' })
  })

  it('saves a new anthropic key against the anthropic endpoint', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ apiKeyConfigured: true }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const input = await screen.findByPlaceholderText('sk-ant-...')

    await user.type(input, 'sk-ant-newkey')
    await user.click(screen.getByRole('button', { name: /save anthropic key/i }))

    await waitFor(() => expect(input).toHaveValue(''))
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/anthropic/api-key')
    expect(JSON.parse(options.body)).toEqual({ apiKey: 'sk-ant-newkey' })
  })

  it('removes the openai key', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ openaiApiKeyConfigured: true }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ apiKeyConfigured: false }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const openaiKey = (await screen.findByRole('heading', { name: 'OpenAI API key' })).closest('section')

    await user.click(within(openaiKey).getByRole('button', { name: /remove/i }))

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))
    expect(global.fetch.mock.calls[1][0]).toContain('/api/admin/config/openai/api-key')
    expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toEqual({ apiKey: '' })
  })

  it('saves the openai model once it is edited', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ openaiModel: 'gpt-4o' }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ model: 'gpt-5.2-codex' }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const input = await screen.findByDisplayValue('gpt-4o')

    await user.clear(input)
    await user.type(input, 'gpt-5.2-codex')
    await user.click(screen.getByRole('button', { name: /^save model$/i }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/openai/model')
    expect(JSON.parse(options.body)).toEqual({ model: 'gpt-5.2-codex' })
  })

  it('saves the anthropic model against the anthropic endpoint', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ anthropicModel: 'claude-sonnet-5' }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ model: 'claude-opus-5' }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const input = await screen.findByDisplayValue('claude-sonnet-5')

    await user.clear(input)
    await user.type(input, 'claude-opus-5')
    await user.click(screen.getByRole('button', { name: /save anthropic model/i }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/anthropic/model')
    expect(JSON.parse(options.body)).toEqual({ model: 'claude-opus-5' })
  })

  it('saves a new openrouter key against the openrouter endpoint', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ apiKeyConfigured: true }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const input = await screen.findByPlaceholderText('sk-or-v1-...')

    await user.type(input, 'sk-or-v1-newkey')
    await user.click(screen.getByRole('button', { name: /save openrouter key/i }))

    await waitFor(() => expect(input).toHaveValue(''))
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/openrouter/api-key')
    expect(JSON.parse(options.body)).toEqual({ apiKey: 'sk-or-v1-newkey' })
  })

  it('saves the openrouter model against the openrouter endpoint', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ openrouterModel: 'deepseek/deepseek-chat' }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ model: 'moonshotai/kimi-k2' }) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)
    const input = await screen.findByDisplayValue('deepseek/deepseek-chat')

    await user.clear(input)
    await user.type(input, 'moonshotai/kimi-k2')
    await user.click(screen.getByRole('button', { name: /save openrouter model/i }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/openrouter/model')
    expect(JSON.parse(options.body)).toEqual({ model: 'moonshotai/kimi-k2' })
  })

  it('reports the openrouter key status without rendering the key', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ openrouterApiKeyConfigured: true }))

    render(<AdminLlm token="tok" onLogout={vi.fn()} />)

    const section = (await screen.findByRole('heading', { name: 'OpenRouter API key' })).closest('section')
    expect(within(section).getByText('configured')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Paste a new key to replace it')).toBeInTheDocument()
  })

  it('logs out on a 401', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })

    render(<AdminLlm token="expired" onLogout={onLogout} />)

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalled()
    })
  })

  it('logs out on a 401 when switching provider', async () => {
    const onLogout = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={onLogout} />)
    const select = await screen.findByRole('combobox', { name: /active provider/i })

    await user.selectOptions(select, 'anthropic')
    await user.click(screen.getByRole('button', { name: /save provider/i }))

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalled()
    })
  })

  it('logs out on a 401 when saving a key', async () => {
    const onLogout = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    const user = userEvent.setup()

    render(<AdminLlm token="tok" onLogout={onLogout} />)
    const input = await screen.findByPlaceholderText('sk-...')

    await user.type(input, 'sk-key')
    await user.click(screen.getByRole('button', { name: /save key/i }))

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalled()
    })
  })

  describe('model per channel', () => {
    it('shows every channel following the active provider until one is picked', async () => {
      global.fetch = vi.fn().mockResolvedValue(mockGet())

      render(<AdminLlm token="tok" onLogout={vi.fn()} />)

      for (const title of ['Chat', 'Bots and routines', 'MCP', 'PR review']) {
        expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
        expect(screen.getByRole('combobox', { name: `${title} provider` })).toHaveValue('')
        expect(screen.getByRole('textbox', { name: `${title} model` })).toHaveValue('')
      }
      const options = within(screen.getByRole('combobox', { name: 'Chat provider' })).getAllByRole('option')
      expect(options.map(option => option.textContent)).toEqual([
        'Same as the active provider',
        'OpenAI',
        'Anthropic',
        'OpenRouter',
      ])
    })

    it('shows the stored override of a channel and whether it can run', async () => {
      global.fetch = vi.fn().mockResolvedValue(
        mockGet({
          channels: [
            { id: 'chat', provider: '', model: '', configured: true },
            { id: 'bots', provider: 'anthropic', model: 'claude-haiku-5-5', configured: false },
            { id: 'mcp', provider: '', model: '', configured: true },
            { id: 'review', provider: '', model: '', configured: true },
          ],
        })
      )

      render(<AdminLlm token="tok" onLogout={vi.fn()} />)

      expect(await screen.findByRole('combobox', { name: 'Bots and routines provider' })).toHaveValue('anthropic')
      expect(screen.getByRole('textbox', { name: 'Bots and routines model' })).toHaveValue('claude-haiku-5-5')
      const channels = screen.getByRole('heading', { name: 'Model per channel' }).closest('section')
      expect(within(channels).getAllByText('not configured')).toHaveLength(1)
    })

    it('saves the provider of one channel and refreshes its status', async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(
          mockGet({
            anthropicApiKeyConfigured: true,
            channels: CHANNELS.map(channel => ({ ...channel, configured: false })),
          })
        )
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ provider: 'anthropic', configured: true }),
        })
      const user = userEvent.setup()

      render(<AdminLlm token="tok" onLogout={vi.fn()} />)
      const select = await screen.findByRole('combobox', { name: 'Bots and routines provider' })

      await user.selectOptions(select, 'anthropic')
      await user.click(screen.getByRole('button', { name: 'Save bots provider' }))

      expect(await screen.findByText('Saved')).toBeInTheDocument()
      expect(global.fetch).toHaveBeenCalledTimes(2)
      const [url, options] = global.fetch.mock.calls[1]
      expect(url).toContain('/api/admin/config/llm/channels/bots/provider')
      expect(options.method).toBe('PUT')
      expect(JSON.parse(options.body)).toEqual({ provider: 'anthropic' })
      expect(select).toHaveValue('anthropic')
      const channels = screen.getByRole('heading', { name: 'Model per channel' }).closest('section')
      expect(within(channels).getAllByText('not configured')).toHaveLength(3)
      expect(screen.getByRole('combobox', { name: 'Chat provider' })).toHaveValue('')
    })

    it('saves the model of one channel', async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(mockGet())
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ model: 'gpt-6-luna', configured: true }) })
      const user = userEvent.setup()

      render(<AdminLlm token="tok" onLogout={vi.fn()} />)
      const input = await screen.findByRole('textbox', { name: 'MCP model' })

      await user.type(input, 'gpt-6-luna')
      await user.click(screen.getByRole('button', { name: 'Save MCP model' }))

      expect(await screen.findByText('Saved')).toBeInTheDocument()
      const [url, options] = global.fetch.mock.calls[1]
      expect(url).toContain('/api/admin/config/llm/channels/mcp/model')
      expect(JSON.parse(options.body)).toEqual({ model: 'gpt-6-luna' })
      expect(input).toHaveValue('gpt-6-luna')
    })

    it('clears the model of a channel so it follows the provider model again', async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(
          mockGet({
            channels: [
              { id: 'chat', provider: '', model: '', configured: true },
              { id: 'bots', provider: '', model: '', configured: true },
              { id: 'mcp', provider: '', model: '', configured: true },
              { id: 'review', provider: 'anthropic', model: 'claude-haiku-5-5', configured: true },
            ],
          })
        )
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ model: '', configured: true }) })
      const user = userEvent.setup()

      render(<AdminLlm token="tok" onLogout={vi.fn()} />)

      await user.click(await screen.findByRole('button', { name: 'Clear review model' }))

      await waitFor(() => expect(screen.getByRole('textbox', { name: 'PR review model' })).toHaveValue(''))
      const [url, options] = global.fetch.mock.calls[1]
      expect(url).toContain('/api/admin/config/llm/channels/review/model')
      expect(JSON.parse(options.body)).toEqual({ model: '' })
      expect(screen.queryByRole('button', { name: 'Clear review model' })).not.toBeInTheDocument()
    })

    it('logs out on a 401 when saving a channel provider', async () => {
      const onLogout = vi.fn()
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(mockGet())
        .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
      const user = userEvent.setup()

      render(<AdminLlm token="tok" onLogout={onLogout} />)
      const select = await screen.findByRole('combobox', { name: 'Chat provider' })

      await user.selectOptions(select, 'openai')
      await user.click(screen.getByRole('button', { name: 'Save chat provider' }))

      await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    })
  })
})
