import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import BriefForm from './BriefForm.jsx'
import { VIDEO_BRIEF_FOCUS } from '../../../constants.js'

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const BRIEF_URL = `/api/videos/${VIDEO_ID}/brief`
const REPOS = [
  { fullName: 'acme/shop', description: 'Web app', language: 'TypeScript' },
  { fullName: 'acme/api', description: 'Backend', language: 'Python' },
]
const BRIEF = {
  idea: 'How a customer shares a report',
  repos: ['acme/shop'],
  path: null,
  audience: 'customers',
  language: 'en',
  format: '16:9',
  durationSeconds: 30,
  pace: 'relaxed',
  attachments: [{ name: 'spec.pdf', text: 'Reports are shared at once.' }],
  voiceover: false,
}
const READY_VERSION = { version: 2, status: 'ready' }
const VIDEO = {
  id: VIDEO_ID,
  title: 'Shared reports',
  status: 'ready',
  stage: 'production',
  brief: BRIEF,
  storyboard: { scenes: [{ id: 'hook', title: 'Hook' }] },
  versions: [READY_VERSION],
}
const logout = vi.fn()

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes = {}) {
  const all = { 'GET /api/repos': respond({ repos: REPOS }), ...routes }

  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const response = all[`${options.method ?? 'GET'} ${url.split('?')[0]}`]
    return Promise.resolve(response ?? respond({}, 404))
  })
}

function saveCalls() {
  return global.fetch.mock.calls.filter(([url, options]) => url === BRIEF_URL && options.method === 'PUT')
}

function StudioProbe() {
  const { state } = useLocation()

  return <p>Studio on {state?.step}</p>
}

function impactNotice() {
  return screen.getByText(/Change anything here|You changed/)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('BriefForm', () => {
  it('opens a saved brief as the first step of its video, filled in, with nothing to save yet', async () => {
    mockApi()
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}/brief`]}>
        <Routes>
          <Route path="/videos/:id/brief" element={<BriefForm video={VIDEO} token="tok" onLogout={logout} />} />
          <Route path="/videos/:id" element={<StudioProbe />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Shared reports' })).toBeInTheDocument()
    expect(screen.getByText('Brief').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('textbox', { name: 'What do you want to show?' })).toHaveValue(BRIEF.idea)
    expect(screen.getByRole('list', { name: 'Attachments' })).toHaveTextContent('spec.pdf')
    expect(await screen.findByRole('checkbox', { name: /acme\/shop/ })).toBeChecked()
    expect(screen.queryByText('Start from')).toBeNull()
    expect(impactNotice()).toHaveTextContent('Change anything here and Soporti tells you what it has to redo.')

    await user.click(screen.getByRole('button', { name: 'Back to storyboard' }))

    expect(await screen.findByText('Studio on storyboard')).toBeInTheDocument()
    expect(saveCalls()).toHaveLength(0)
  })

  it('says a change redoes the storyboard and saves the whole brief before going back to it', async () => {
    mockApi({ [`PUT ${BRIEF_URL}`]: respond({ video: { ...VIDEO, stage: 'drafting' } }, 202) })
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}/brief`]}>
        <Routes>
          <Route path="/videos/:id/brief" element={<BriefForm video={VIDEO} token="tok" onLogout={logout} />} />
          <Route path="/videos/:id" element={<StudioProbe />} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('checkbox', { name: /acme\/api/ }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Who is it for?' }), 'sales')

    expect(impactNotice()).toHaveTextContent(
      'You changed the audience and the repos. Saving redoes the storyboard; version 2 of the video stays as it is.'
    )

    await user.click(screen.getByRole('button', { name: 'Save and redo storyboard' }))

    expect(await screen.findByText('Studio on storyboard')).toBeInTheDocument()
    expect(saveCalls()).toHaveLength(1)
    expect(saveCalls()[0][1].headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(saveCalls()[0][1].body)).toEqual({
      brief: { ...BRIEF, repos: ['acme/shop', 'acme/api'], audience: 'sales' },
    })
  })

  it('keeps the storyboard for the next version when only the pace changed', async () => {
    mockApi()
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BriefForm video={VIDEO} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('radio', { name: 'Fast' }))

    expect(impactNotice()).toHaveTextContent(
      'You changed the pace. The storyboard stays, and the next version uses it.'
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it('names the files when one is removed and never talks about versions before one is made', async () => {
    mockApi()
    const user = userEvent.setup()
    const video = { ...VIDEO, status: 'storyboard', stage: 'storyboard', versions: [] }

    render(
      <MemoryRouter>
        <BriefForm video={video} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: /^×$/ }))

    expect(impactNotice()).toHaveTextContent('You changed the files. Saving redoes the storyboard.')
  })

  it('warns while a version is made and shows why the server refused the change, keeping it', async () => {
    const refusal = 'A version of the video is being made. Wait for it to finish or cancel it, then change the brief.'
    mockApi({ [`PUT ${BRIEF_URL}`]: respond({ error: refusal }, 409) })
    const user = userEvent.setup()
    const video = { ...VIDEO, status: 'running', versions: [{ version: 3, status: 'running' }, READY_VERSION] }

    render(
      <MemoryRouter>
        <BriefForm video={video} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    expect(
      screen.getByText(
        'A version of the video is being made. Save your changes once it is ready, or stop it from the video.'
      )
    ).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es')
    await user.click(screen.getByRole('button', { name: 'Save and redo storyboard' }))

    expect(await screen.findByText(refusal)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveValue('es')
    expect(saveCalls()).toHaveLength(1)
    expect(JSON.parse(saveCalls()[0][1].body)).toEqual({ brief: { ...BRIEF, language: 'es' } })
  })

  it('keeps the voiceover switch of a voiced brief while speech is not ready, so it can be switched off', async () => {
    const voiced = { ...VIDEO, brief: { ...BRIEF, voiceover: true } }
    mockApi({
      'GET /api/voice': respond({ voice: { available: false, speechReady: false } }),
      [`PUT ${BRIEF_URL}`]: respond({ video: { ...voiced, brief: BRIEF } }),
    })
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BriefForm video={voiced} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    const toggle = screen.getByRole('switch', { name: 'Voiceover' })
    expect(toggle).toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Fast' }))

    await waitFor(() => expect(impactNotice()).toHaveTextContent(/No voice is set up to read the voiceover now/))
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()

    await user.click(screen.getByRole('switch', { name: 'Voiceover' }))

    expect(screen.getByRole('switch', { name: 'Voiceover' })).not.toBeChecked()
    expect(impactNotice()).toHaveTextContent('You changed the pace and the voiceover.')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await vi.waitFor(() => expect(saveCalls()).toHaveLength(1))
    expect(JSON.parse(saveCalls()[0][1].body)).toEqual({ brief: { ...BRIEF, pace: 'fast' } })
  })

  it('offers the voiceover switch of a silent brief only once speech is ready', async () => {
    mockApi({ 'GET /api/voice': respond({ voice: { available: true, speechReady: true } }) })

    const { unmount } = render(
      <MemoryRouter>
        <BriefForm video={VIDEO} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('switch', { name: 'Voiceover' })).not.toBeChecked()

    unmount()
    mockApi({ 'GET /api/voice': respond({ voice: { available: false, speechReady: false } }) })
    render(
      <MemoryRouter>
        <BriefForm video={VIDEO} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => url.endsWith('/api/voice'))).toBe(true))
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))

    expect(screen.queryByRole('switch', { name: 'Voiceover' })).toBeNull()
  })

  it('warns while the storyboard is drafted', () => {
    mockApi()

    render(
      <MemoryRouter>
        <BriefForm video={{ ...VIDEO, status: 'drafting', stage: 'drafting' }} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    expect(
      screen.getByText('Soporti is drafting the storyboard. Save your changes once it is ready.')
    ).toBeInTheDocument()
  })

  it('goes to the storyboard or the video of the video from the steps', async () => {
    mockApi()
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}/brief`]}>
        <Routes>
          <Route path="/videos/:id/brief" element={<BriefForm video={VIDEO} token="tok" onLogout={logout} />} />
          <Route path="/videos/:id" element={<StudioProbe />} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Video' }))

    expect(await screen.findByText('Studio on video')).toBeInTheDocument()
  })

  it('opens at the repo search when it comes to add a repo, and nowhere in particular otherwise', () => {
    mockApi()

    const { unmount } = render(
      <MemoryRouter
        initialEntries={[{ pathname: `/videos/${VIDEO_ID}/brief`, state: { focus: VIDEO_BRIEF_FOCUS.REPOS } }]}
      >
        <BriefForm video={VIDEO} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    expect(screen.getByRole('searchbox', { name: 'Find a repo' })).toHaveFocus()

    unmount()
    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}/brief`]}>
        <BriefForm video={VIDEO} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    expect(screen.getByRole('searchbox', { name: 'Find a repo' })).not.toHaveFocus()
  })

  it('offers only the storyboard among the steps before the video is made', () => {
    mockApi()

    render(
      <MemoryRouter>
        <BriefForm video={{ ...VIDEO, status: 'storyboard', stage: 'storyboard' }} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    const steps = screen.getByRole('navigation', { name: 'Steps' })

    expect(within(steps).getByRole('button', { name: 'Storyboard' })).toBeInTheDocument()
    expect(within(steps).queryByRole('button', { name: 'Video' })).toBeNull()
  })

  it('keeps the repo of the pull request ticked and locked while the idea keeps its link', async () => {
    mockApi()
    const video = {
      ...VIDEO,
      brief: {
        ...BRIEF,
        idea: 'https://example.com/acme/shop/pull/482',
        source: { kind: 'pull-request', repo: 'acme/shop', number: 482 },
      },
    }

    render(
      <MemoryRouter>
        <BriefForm video={video} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    await waitFor(() => expect(screen.getByRole('checkbox', { name: /acme\/shop/ })).toBeDisabled())
    expect(screen.getByRole('list', { name: 'Selected repos' })).toHaveTextContent('read for the pull request')
  })
})
