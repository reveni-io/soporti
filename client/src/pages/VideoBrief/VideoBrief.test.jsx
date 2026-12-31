import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import VideoBrief from './VideoBrief.jsx'
import { pullRequestSourceFixture } from './__fixtures__/pull-request.js'
import { VIDEO_START_KINDS } from '../../constants.js'

const STORY_ID = 1290
const STORY_TITLE = 'Repeat an order'
const STORY_TOOLS_URL = '/api/videos/story-tools'
const TOOL_ID = 'shortcut'
const TOOL_NAME = 'Shortcut'
const VIDEO = { id: '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601', title: 'Reports', stage: 'drafting' }
const REPOS = [
  { fullName: 'acme/shop', description: 'Web app', language: 'TypeScript' },
  { fullName: 'acme/api', description: 'Backend', language: 'Python' },
]
const PULL_REQUEST_LINK = 'https://example.com/acme/shop/pull/482'
const logout = vi.fn()

vi.mock('../../hooks/useAuth/useAuth.js', () => ({
  useAuth: () => ({ token: 'tok', logout }),
}))

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes = {}) {
  const all = {
    'GET /api/repos': respond({ repos: REPOS }),
    'POST /api/videos': respond({ video: VIDEO }, 201),
    ...routes,
  }
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const response = all[`${options.method ?? 'GET'} ${url.split('?')[0]}`]
    return Promise.resolve(response ?? respond({}, 404))
  })
}

function createCall() {
  return global.fetch.mock.calls.filter(([url, options]) => url === '/api/videos' && options.method === 'POST')
}

function ideaBox() {
  return screen.getByRole('textbox', { name: 'What do you want to show?' })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('VideoBrief', () => {
  it('shows the brief as the first step of a new video, with a way back to the videos', async () => {
    mockApi()
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: 'New video' })).toBeInTheDocument()
    expect(screen.getByText('Brief').closest('li')).toHaveAttribute('aria-current', 'step')

    await user.click(screen.getByRole('link', { name: 'Back to videos' }))

    expect(screen.getByText('Videos page')).toBeInTheDocument()
  })

  it('opens the saved brief of a video when it is given one', async () => {
    mockApi({
      [`GET /api/videos/${VIDEO.id}`]: respond({
        video: {
          ...VIDEO,
          status: 'storyboard',
          stage: 'storyboard',
          brief: {
            idea: 'Reports in one click',
            repos: ['acme/shop'],
            path: null,
            audience: 'customers',
            language: 'en',
            format: '16:9',
            durationSeconds: 30,
            pace: 'relaxed',
            attachments: [],
            voiceover: false,
          },
          storyboard: null,
          versions: [],
        },
      }),
    })

    render(
      <MemoryRouter>
        <VideoBrief videoId={VIDEO.id} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument()
    expect(ideaBox()).toHaveValue('Reports in one click')
    expect(screen.getByRole('button', { name: 'Back to storyboard' })).toBeInTheDocument()
  })

  it('shows inline errors and sends nothing when the brief is incomplete', async () => {
    mockApi()
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    expect(screen.getByText('Say what you want to show.')).toBeInTheDocument()
    expect(screen.getByText('Pick at least one repo.')).toBeInTheDocument()
    expect(ideaBox()).toHaveAttribute('aria-invalid', 'true')
    expect(createCall()).toHaveLength(0)
  })

  it('clears an inline error as soon as its field is fixed', async () => {
    mockApi()
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))
    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))

    expect(screen.queryByText('Say what you want to show.')).not.toBeInTheDocument()
    expect(screen.queryByText('Pick at least one repo.')).not.toBeInTheDocument()
    expect(ideaBox()).toHaveAttribute('aria-invalid', 'false')
    expect(createCall()).toHaveLength(0)
  })

  it('keeps the brief open when Enter is pressed in the repo search or the folder', async () => {
    mockApi()
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))
    await user.type(screen.getByRole('searchbox', { name: 'Find a repo' }), 'api{Enter}')
    await user.type(screen.getByRole('textbox', { name: /Folder/ }), 'apps/web{Enter}')

    expect(createCall()).toHaveLength(0)
    expect(screen.queryByText('Studio page')).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Find a repo' })).toHaveValue('api')
  })

  it('locks the brief while it waits for the deduction before creating the video', async () => {
    let answerSuggestion

    mockApi({
      'POST /api/videos/brief-suggestion': new Promise(resolve => {
        answerSuggestion = resolve
      }),
    })

    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    expect(ideaBox()).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: /acme\/shop/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Create storyboard' })).toBeDisabled()
    expect(createCall()).toHaveLength(0)

    answerSuggestion(respond({ suggestion: null }))

    expect(await screen.findByText('Studio page')).toBeInTheDocument()
    expect(createCall()).toHaveLength(1)
    expect(JSON.parse(createCall()[0][1].body).brief).toMatchObject({ idea: 'Reports', repos: ['acme/shop'] })
  })

  it('creates the video with the whole brief and opens its studio', async () => {
    mockApi()
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), '  How sharing works  ')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/api/ }))
    await user.click(screen.getByRole('checkbox', { name: /acme\/shop/ }))
    await user.type(screen.getByRole('textbox', { name: 'Folder optional' }), 'apps/reports')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Who is it for?' }), 'sales')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es')
    await user.click(screen.getByRole('radio', { name: 'Tall 9:16' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Length' }), { target: { value: '72' } })
    await user.click(screen.getByRole('radio', { name: 'Fast' }))
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    expect(await screen.findByText('Studio page')).toBeInTheDocument()
    expect(createCall()).toHaveLength(1)
    expect(JSON.parse(createCall()[0][1].body)).toEqual({
      brief: {
        idea: 'How sharing works',
        repos: ['acme/api', 'acme/shop'],
        path: 'apps/reports',
        audience: 'sales',
        language: 'es',
        format: '9:16',
        durationSeconds: 72,
        pace: 'fast',
        attachments: [],
        voiceover: false,
      },
    })
  })

  it('sends the defaults: no folder, relaxed pace, wide and 30 seconds', async () => {
    mockApi()
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByRole('radio', { name: 'Relaxed' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Wide 16:9' })).toBeChecked()
    expect(screen.getByRole('slider', { name: 'Length' })).toHaveValue('30')
    expect(screen.getByText('Text stays on screen long enough to read twice.')).toBeInTheDocument()

    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    await waitFor(() => expect(createCall()).toHaveLength(1))
    expect(JSON.parse(createCall()[0][1].body).brief).toEqual({
      idea: 'Reports',
      repos: ['acme/shop'],
      path: null,
      audience: 'customers',
      language: 'en',
      format: '16:9',
      durationSeconds: 30,
      pace: 'relaxed',
      attachments: [],
      voiceover: false,
    })
  })

  it('offers the voiceover when a voice can read it and sends it switched on', async () => {
    mockApi({ 'GET /api/voice': respond({ voice: { available: false, speechReady: true, avatarVersion: null } }) })
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))
    await user.click(await screen.findByRole('switch', { name: 'Voiceover' }))
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    await waitFor(() => expect(createCall()).toHaveLength(1))
    expect(JSON.parse(createCall()[0][1].body).brief.voiceover).toBe(true)

    const voiceCalls = global.fetch.mock.calls.filter(([url]) => url === '/api/voice')

    expect(voiceCalls).toHaveLength(1)
    expect(voiceCalls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('leaves the voiceover out when no voice can read it', async () => {
    mockApi({ 'GET /api/voice': respond({ voice: { available: true, speechReady: false, avatarVersion: null } }) })
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
        </Routes>
      </MemoryRouter>
    )

    await screen.findByRole('checkbox', { name: /acme\/shop/ })
    await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url === '/api/voice')).toBe(true))

    expect(screen.queryByRole('switch', { name: 'Voiceover' })).not.toBeInTheDocument()
  })

  it('uploads attachments and sends documents as text and images by id', async () => {
    mockApi({
      'POST /api/attachments': respond({ attachment: { name: 'spec.pdf', text: 'Sharing rules', truncated: false } }),
    })
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))
    await user.upload(
      screen.getByLabelText('Attach files'),
      new File(['%PDF'], 'spec.pdf', { type: 'application/pdf' })
    )
    expect(await screen.findByText('spec.pdf')).toBeInTheDocument()

    mockApi({ 'POST /api/attachments': respond({ attachment: { name: 'logo.png', imageId: 'img-1' } }) })
    await user.upload(screen.getByLabelText('Attach files'), new File(['png'], 'logo.png', { type: 'image/png' }))
    expect(await screen.findByText('logo.png')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    expect(await screen.findByText('Studio page')).toBeInTheDocument()
    const uploads = global.fetch.mock.calls.filter(([url]) => url.startsWith('/api/attachments?'))
    expect(uploads).toHaveLength(1)
    expect(uploads[0][0]).toBe('/api/attachments?name=logo.png')
    expect(uploads[0][1].headers['Content-Type']).toBe('image/png')
    expect(createCall()).toHaveLength(1)
    expect(JSON.parse(createCall()[0][1].body).brief.attachments).toEqual([
      { name: 'spec.pdf', text: 'Sharing rules' },
      { name: 'logo.png', imageId: 'img-1' },
    ])
  })

  it('removes an attachment from the brief', async () => {
    mockApi({ 'POST /api/attachments': respond({ attachment: { name: 'logo.png', imageId: 'img-1' } }) })
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.upload(screen.getByLabelText('Attach files'), new File(['png'], 'logo.png', { type: 'image/png' }))
    await user.click(await screen.findByTitle('Remove logo.png'))

    expect(screen.queryByText('logo.png')).toBeNull()
  })

  it('shows the error the server returns and stays on the brief', async () => {
    mockApi({ 'POST /api/videos': respond({ error: 'The repo acme/shop is not available.' }, 400) })
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    expect(await screen.findByText('The repo acme/shop is not available.')).toBeInTheDocument()
    expect(screen.queryByText('Studio page')).toBeNull()
  })

  it('logs out when the session expired on submit', async () => {
    mockApi({ 'POST /api/videos': respond({}, 401) })
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), 'Reports')
    await user.click(await screen.findByRole('checkbox', { name: /acme\/shop/ }))
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('fills the brief in from the sentence and asks which repo when more than one fits', async () => {
    mockApi({
      'POST /api/videos/brief-suggestion': respond({
        suggestion: { fields: { format: '9:16', durationSeconds: 20 }, candidates: ['acme/shop', 'acme/api'] },
      }),
    })

    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos" element={<p>Videos page</p>} />
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.type(ideaBox(), 'A 20 s vertical clip of the new checkout')
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    const question = await screen.findByRole('group', { name: 'Which of these is it about?' })

    expect(within(question).getByText('Pick at least one repo.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Tall 9:16' })).toBeChecked()
    expect(screen.getByText('Filled in from what you wrote')).toBeInTheDocument()
    expect(createCall()).toHaveLength(0)

    await user.click(within(question).getByRole('button', { name: 'acme/api' }))
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    expect(await screen.findByText('Studio page')).toBeInTheDocument()
    expect(createCall()).toHaveLength(1)
    expect(JSON.parse(createCall()[0][1].body).brief).toMatchObject({
      idea: 'A 20 s vertical clip of the new checkout',
      repos: ['acme/api'],
      format: '9:16',
      durationSeconds: 20,
    })
  })

  it('shows the pull request a pasted link points to and creates the video from it', async () => {
    mockApi({
      'POST /api/videos/brief-suggestion': respond({
        suggestion: { fields: { repos: ['acme/shop'] }, candidates: [] },
        source: pullRequestSourceFixture,
        sourceError: null,
      }),
    })

    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(ideaBox())
    await user.paste(PULL_REQUEST_LINK)

    expect(await screen.findByText('Add recurring orders')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A pull request' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('checkbox', { name: /acme\/shop/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /acme\/shop/ })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Create storyboard' }))

    expect(await screen.findByText('Studio page')).toBeInTheDocument()
    expect(createCall()).toHaveLength(1)
    expect(JSON.parse(createCall()[0][1].body).brief).toMatchObject({
      idea: PULL_REQUEST_LINK,
      repos: ['acme/shop'],
    })
  })

  it('offers a story when a task tool is connected and shows the story a pasted link points to', async () => {
    mockApi({
      [`GET ${STORY_TOOLS_URL}`]: respond({ storyTools: [TOOL_NAME] }),
      'POST /api/videos/brief-suggestion': respond({
        suggestion: { fields: { repos: ['acme/api'] }, candidates: [] },
        source: { kind: VIDEO_START_KINDS.STORY, tool: TOOL_ID, id: STORY_ID, title: STORY_TITLE, toolName: TOOL_NAME },
        sourceError: null,
      }),
    })

    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
          <Route path="/videos/:id" element={<p>Studio page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'A story' }))
    await user.paste(`https://app.example.com/acme/story/${STORY_ID}`)

    expect(await screen.findByText(STORY_TITLE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A story' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('checkbox', { name: /acme\/api/ })).toBeChecked()
  })

  it('never offers a story when no task tool is connected', async () => {
    mockApi({ [`GET ${STORY_TOOLS_URL}`]: respond({ storyTools: [] }) })

    render(
      <MemoryRouter initialEntries={['/videos/new']}>
        <Routes>
          <Route path="/videos/new" element={<VideoBrief />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(global.fetch.mock.calls.filter(([url]) => url === STORY_TOOLS_URL)).toHaveLength(1)
    })

    expect(global.fetch).toHaveBeenCalledWith(STORY_TOOLS_URL, expect.anything())

    await act(() => new Promise(resolve => setTimeout(resolve)))

    expect(screen.queryByRole('button', { name: 'A story' })).not.toBeInTheDocument()
  })
})
