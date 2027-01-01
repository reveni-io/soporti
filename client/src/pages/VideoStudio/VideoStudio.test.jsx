import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import VideoStudio from './VideoStudio.jsx'
import { readyVersionFixture, storyboardVideoFixture } from './__fixtures__/video.js'
import {
  VIDEO_BRIEF_FOCUS,
  VIDEO_MAX_ATTACHMENTS,
  VIDEO_PREVIEW_MESSAGES,
  VIDEO_PREVIEW_SOURCE,
} from '../../constants.js'

const VIDEO_ID = storyboardVideoFixture.id
const VIDEO_URL = `/api/videos/${VIDEO_ID}`
const logout = vi.fn()

vi.mock('../../hooks/useAuth/useAuth.js', () => ({
  useAuth: () => ({ token: 'tok', logout }),
}))

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const response = routes[`${options.method ?? 'GET'} ${url}`]
    return Promise.resolve(response ?? respond({}, 404))
  })
}

function respondBlob(content) {
  return { ok: true, status: 200, blob: async () => new Blob([content]) }
}

function productionVideo(versions, overrides = {}) {
  return {
    ...storyboardVideoFixture,
    status: versions[0].status,
    stage: 'production',
    versions,
    ...overrides,
  }
}

function narratedVideo(narrationSeconds) {
  const scenes = storyboardVideoFixture.storyboard.scenes.map(scene => {
    return { ...scene, narration: 'Write once, send often.', narrationSeconds }
  })

  return {
    ...storyboardVideoFixture,
    brief: { ...storyboardVideoFixture.brief, voiceover: true },
    storyboard: { ...storyboardVideoFixture.storyboard, scenes },
  }
}

function callsTo(method, url) {
  return global.fetch.mock.calls.filter(([calledUrl, options = {}]) => {
    return calledUrl === url && (options.method ?? 'GET') === method
  })
}

function BriefProbe() {
  const location = useLocation()

  return <p>{`Brief page, focus on ${location.state?.focus}`}</p>
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('VideoStudio', () => {
  it('shows the conversation and the storyboard side by side', async () => {
    mockApi({ [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }) })

    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading the video…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Email templates' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Conversation' })).toHaveTextContent('Explain email templates')
    expect(screen.getByRole('region', { name: 'Storyboard' })).toHaveTextContent('Emails that sound like you')
  })

  it('shows the drafting state while the first storyboard is written', async () => {
    const drafting = { ...storyboardVideoFixture, status: 'drafting', stage: 'drafting', storyboard: null }
    mockApi({ [`GET ${VIDEO_URL}`]: respond({ video: drafting }) })

    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Reading the repos and drafting scenes…')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeDisabled()
  })

  it('sends a message and shows the storyboard being revised', async () => {
    const user = userEvent.setup()
    const revising = {
      ...storyboardVideoFixture,
      status: 'drafting',
      stage: 'drafting',
      messages: [
        ...storyboardVideoFixture.messages,
        { id: 3, role: 'user', content: 'Make the intro shorter', version: null, createdAt: '2026-10-30T10:02:00Z' },
      ],
    }
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`POST ${VIDEO_URL}/messages`]: respond({ video: revising }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'Make the intro shorter')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText('Make the intro shorter')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('')
    expect(JSON.parse(callsTo('POST', `${VIDEO_URL}/messages`)[0][1].body)).toEqual({
      text: 'Make the intro shorter',
      attachments: [],
      instants: [],
    })
  })

  it('asks for generation and shows why the server refused it', async () => {
    const user = userEvent.setup()
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`POST ${VIDEO_URL}/generate`]: respond({ error: 'Video generation is not available yet.' }, 409),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Generate video' }))

    expect(await screen.findByText('Video generation is not available yet.')).toBeInTheDocument()
    expect(callsTo('POST', `${VIDEO_URL}/generate`)).toHaveLength(1)
  })

  it('switches to production when generation starts', async () => {
    const user = userEvent.setup()
    const production = {
      ...storyboardVideoFixture,
      status: 'queued',
      stage: 'production',
      versions: [{ ...readyVersionFixture, status: 'queued', previewReady: false, hasVideo: false }],
      queuePosition: 1,
    }
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`POST ${VIDEO_URL}/generate`]: respond({ video: production }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Generate video' }))

    expect(
      await screen.findByText('Another video is being generated. Yours starts in about 15 min.')
    ).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Video' })).toBeInTheDocument()
  })

  it('saves an edit still being typed before it generates the video', async () => {
    const user = userEvent.setup()
    const edited = {
      ...storyboardVideoFixture,
      storyboard: {
        ...storyboardVideoFixture.storyboard,
        scenes: [{ ...storyboardVideoFixture.storyboard.scenes[0], onScreenText: 'Sounds like you' }],
      },
    }

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`PUT ${VIDEO_URL}/storyboard`]: respond({ video: edited }),
      [`POST ${VIDEO_URL}/generate`]: respond({ error: 'Video generation is not available yet.' }, 409),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    const text = await screen.findByRole('textbox', { name: 'Text on screen' })
    await user.clear(text)
    await user.type(text, 'Sounds like you')
    await user.click(screen.getByRole('button', { name: 'Generate video' }))

    expect(await screen.findByText('Video generation is not available yet.')).toBeInTheDocument()
    const requests = global.fetch.mock.calls.map(([url, options = {}]) => `${options.method ?? 'GET'} ${url}`)
    expect(requests.filter(request => request !== `GET ${VIDEO_URL}`)).toEqual([
      `PUT ${VIDEO_URL}/storyboard`,
      `POST ${VIDEO_URL}/generate`,
    ])
    expect(JSON.parse(callsTo('PUT', `${VIDEO_URL}/storyboard`)[0][1].body).scenes[0]).toEqual({
      id: 'hook',
      onScreenText: 'Sounds like you',
      durationSeconds: 6,
    })
  })

  it('keeps the edit and does not generate when it cannot be saved', async () => {
    const user = userEvent.setup()

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`PUT ${VIDEO_URL}/storyboard`]: respond({ error: 'The video must last from 5 to 90 seconds in total.' }, 400),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'One second more' }))
    await user.click(screen.getByRole('button', { name: 'Generate video' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The video must last from 5 to 90 seconds in total.')
    expect(screen.getByText('7 s')).toBeInTheDocument()
    expect(callsTo('POST', `${VIDEO_URL}/generate`)).toHaveLength(0)
  })

  it('saves a voiceover still being typed before it reads it aloud', async () => {
    const user = userEvent.setup()
    const narrated = narratedVideo(1.5)
    const sceneId = narrated.storyboard.scenes[0].id

    URL.createObjectURL = vi.fn(() => 'blob:scene')
    URL.revokeObjectURL = vi.fn()

    const play = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue()

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: narrated }),
      [`PUT ${VIDEO_URL}/storyboard`]: respond({ video: narrated }),
      [`GET ${VIDEO_URL}/scenes/${sceneId}/voice`]: respondBlob('wav'),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    const script = await screen.findByRole('textbox', { name: 'Voiceover' })

    await user.clear(script)
    await user.type(script, 'Sounds like you.')
    await user.click(screen.getByRole('button', { name: 'Listen' }))

    expect(await screen.findByRole('button', { name: 'Stop' })).toBeInTheDocument()

    const requests = global.fetch.mock.calls.map(([url, options = {}]) => `${options.method ?? 'GET'} ${url}`)

    expect(requests.filter(request => request !== `GET ${VIDEO_URL}`)).toEqual([
      `PUT ${VIDEO_URL}/storyboard`,
      `GET ${VIDEO_URL}/scenes/${sceneId}/voice`,
    ])
    expect(JSON.parse(callsTo('PUT', `${VIDEO_URL}/storyboard`)[0][1].body).scenes[0].narration).toBe(
      'Sounds like you.'
    )
    expect(play).toHaveBeenCalledTimes(1)
    play.mockRestore()
  })

  it('shows the length the voice really took once a voiceover was read aloud', async () => {
    const user = userEvent.setup()
    const sceneId = storyboardVideoFixture.storyboard.scenes[0].id
    const voiceUrl = `${VIDEO_URL}/scenes/${sceneId}/voice`

    URL.createObjectURL = vi.fn(() => 'blob:scene')
    URL.revokeObjectURL = vi.fn()

    const play = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue()

    global.fetch = vi.fn().mockImplementation(url => {
      if (url === voiceUrl) return Promise.resolve(respondBlob('wav'))

      const isRecorded = global.fetch.mock.calls.some(([calledUrl]) => calledUrl === voiceUrl)

      return Promise.resolve(respond({ video: narratedVideo(isRecorded ? 1.9 : 1.5) }))
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(await screen.findByText('It takes about 1.5 s to say, and the scene lasts 6 s.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Listen' }))

    expect(await screen.findByText('It takes about 1.9 s to say, and the scene lasts 6 s.')).toBeInTheDocument()
    expect(callsTo('GET', voiceUrl)).toHaveLength(1)
    expect(callsTo('GET', VIDEO_URL)).toHaveLength(2)
    play.mockRestore()
  })

  it('saves an edit still being typed before it sends a message', async () => {
    const user = userEvent.setup()
    const revising = { ...storyboardVideoFixture, status: 'drafting', stage: 'drafting' }

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`PUT ${VIDEO_URL}/storyboard`]: respond({ video: storyboardVideoFixture }),
      [`POST ${VIDEO_URL}/messages`]: respond({ video: revising }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Delete the scene' }))
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Add a closing scene')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(callsTo('POST', `${VIDEO_URL}/messages`)).toHaveLength(1))
    expect(JSON.parse(callsTo('POST', `${VIDEO_URL}/messages`)[0][1].body)).toEqual({
      text: 'Add a closing scene',
      attachments: [],
      instants: [],
    })
    expect(JSON.parse(callsTo('PUT', `${VIDEO_URL}/storyboard`)[0][1].body).scenes).toEqual([
      { id: 'send', onScreenText: 'Live in minutes', durationSeconds: 24 },
    ])
  })

  it('opens the storyboard of a video in production and goes back to the video', async () => {
    const user = userEvent.setup()

    mockApi({ [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([readyVersionFixture]) }) })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Storyboard' }))

    const storyboard = screen.getByRole('region', { name: 'Storyboard' })
    expect(within(storyboard).getByText(/can no longer be changed here/)).toBeInTheDocument()
    expect(within(storyboard).queryByRole('textbox')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Video' }))

    expect(screen.getByRole('region', { name: 'Video' })).toBeInTheDocument()
  })

  it('saves an edit still being typed before it opens the brief from the steps', async () => {
    const user = userEvent.setup()

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`PUT ${VIDEO_URL}/storyboard`]: respond({ video: storyboardVideoFixture }),
    })
    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}`]}>
        <Routes>
          <Route path="/videos/:id" element={<VideoStudio id={VIDEO_ID} />} />
          <Route path="/videos/:id/brief" element={<p>Brief page</p>} />
        </Routes>
      </MemoryRouter>
    )

    const text = await screen.findByRole('textbox', { name: 'Text on screen' })
    await user.type(text, '!')
    await user.click(screen.getByRole('button', { name: 'Brief' }))

    expect(await screen.findByText('Brief page')).toBeInTheDocument()
    expect(callsTo('PUT', `${VIDEO_URL}/storyboard`)).toHaveLength(1)
    expect(JSON.parse(callsTo('PUT', `${VIDEO_URL}/storyboard`)[0][1].body).scenes[0].onScreenText).toBe(
      'Emails that sound like you!'
    )
  })

  it('opens the brief at its repos from the notice of a missing library', async () => {
    const user = userEvent.setup()
    const video = { ...storyboardVideoFixture, storyboardNotices: { missingLibraries: ['@acme/calendar'] } }

    mockApi({ [`GET ${VIDEO_URL}`]: respond({ video }) })
    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}`]}>
        <Routes>
          <Route path="/videos/:id" element={<VideoStudio id={VIDEO_ID} />} />
          <Route path="/videos/:id/brief" element={<BriefProbe />} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Add the repo' }))

    expect(await screen.findByText(`Brief page, focus on ${VIDEO_BRIEF_FOCUS.REPOS}`)).toBeInTheDocument()
  })

  it('opens the file picker of the conversation from the notice of a missing image', async () => {
    const user = userEvent.setup()
    const video = { ...storyboardVideoFixture, storyboardNotices: { missingImages: ['Acme logo'] } }
    const onPickerOpened = vi.fn()

    mockApi({ [`GET ${VIDEO_URL}`]: respond({ video }) })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    const button = await screen.findByRole('button', { name: 'Attach a logo' })
    const conversation = screen.getByRole('region', { name: 'Conversation' })
    const fileInput = within(conversation).getByLabelText('Attach files')
    fileInput.addEventListener('click', onPickerOpened)
    await user.click(button)

    expect(onPickerOpened).toHaveBeenCalledTimes(1)
    expect(onPickerOpened.mock.calls[0][0].target).toBe(fileInput)
  })

  it('stops offering to attach a logo while the message already holds as many files as it can take', async () => {
    const user = userEvent.setup()
    const video = {
      ...storyboardVideoFixture,
      storyboardNotices: { missingImages: ['Acme logo'], missingLibraries: ['@acme/calendar'] },
    }
    const names = Array.from({ length: VIDEO_MAX_ATTACHMENTS }, (_, index) => `file-${index + 1}.pdf`)
    const uploads = Object.fromEntries(
      names.map(name => [`POST /api/attachments?name=${name}`, respond({ attachment: { name, text: 'Notes' } })])
    )

    mockApi({ [`GET ${VIDEO_URL}`]: respond({ video }), ...uploads })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    const button = await screen.findByRole('button', { name: 'Attach a logo' })
    const conversation = screen.getByRole('region', { name: 'Conversation' })

    expect(button).toBeEnabled()

    await user.upload(
      within(conversation).getByLabelText('Attach files'),
      names.map(name => new File(['%PDF'], name, { type: 'application/pdf' }))
    )

    expect(await within(conversation).findByText(names.at(-1))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Attach a logo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add the repo' })).toBeEnabled()
  })

  it('stays on the studio, keeping the edit, when the storyboard cannot be saved before the brief opens', async () => {
    const user = userEvent.setup()

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`PUT ${VIDEO_URL}/storyboard`]: respond({ error: 'The storyboard could not be saved.' }, 500),
    })
    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}`]}>
        <Routes>
          <Route path="/videos/:id" element={<VideoStudio id={VIDEO_ID} />} />
          <Route path="/videos/:id/brief" element={<p>Brief page</p>} />
        </Routes>
      </MemoryRouter>
    )

    const text = await screen.findByRole('textbox', { name: 'Text on screen' })
    await user.type(text, '!')
    await user.click(screen.getByRole('button', { name: 'Brief' }))

    expect(await screen.findByText(/Your last change is not saved yet/)).toBeInTheDocument()
    expect(callsTo('PUT', `${VIDEO_URL}/storyboard`)).toHaveLength(1)
    expect(JSON.parse(callsTo('PUT', `${VIDEO_URL}/storyboard`)[0][1].body).scenes[0].onScreenText).toBe(
      'Emails that sound like you!'
    )
    expect(screen.queryByText('Brief page')).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Text on screen' })).toHaveValue('Emails that sound like you!')
  })

  it('opens a video in production on the storyboard when it comes back from the brief', async () => {
    mockApi({ [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([readyVersionFixture]) }) })

    render(
      <MemoryRouter initialEntries={[{ pathname: `/videos/${VIDEO_ID}`, state: { step: 'storyboard' } }]}>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('region', { name: 'Storyboard' })).toHaveTextContent(/can no longer be changed here/)
    expect(screen.queryByRole('region', { name: 'Video' })).toBeNull()
  })

  it('drafts the storyboard again after a failure', async () => {
    const user = userEvent.setup()
    const failed = { ...storyboardVideoFixture, storyboard: null, storyboardError: 'The storyboard agent timed out.' }
    const redrafting = { ...failed, status: 'drafting', stage: 'drafting', storyboardError: null }
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: failed }),
      [`POST ${VIDEO_URL}/storyboard`]: respond({ video: redrafting }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Reading the repos and drafting scenes…')).toBeInTheDocument()
    expect(screen.queryByText('The storyboard agent timed out.')).toBeNull()
    expect(callsTo('POST', `${VIDEO_URL}/storyboard`)).toHaveLength(1)
  })

  it('deletes the video after confirming and goes back to the list', async () => {
    const user = userEvent.setup()
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`DELETE ${VIDEO_URL}`]: { ok: true, status: 204 },
    })
    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}`]}>
        <Routes>
          <Route path="/videos/:id" element={<VideoStudio id={VIDEO_ID} />} />
          <Route path="/videos" element={<p>Videos list</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText('Videos list')).toBeInTheDocument()
    expect(callsTo('DELETE', VIDEO_URL)).toHaveLength(1)
  })

  it('shows the error with a way back when the video cannot be loaded', async () => {
    mockApi({ [`GET ${VIDEO_URL}`]: respond({ error: 'Video not found.' }, 404) })

    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Video not found.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to videos' })).toHaveAttribute('href', '/videos')
  })

  it('logs out when the session expired', async () => {
    mockApi({ [`GET ${VIDEO_URL}`]: respond({}, 401) })

    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('logs out when an action hits an expired session', async () => {
    const user = userEvent.setup()
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: storyboardVideoFixture }),
      [`POST ${VIDEO_URL}/generate`]: respond({}, 401),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Generate video' }))

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })
})

function reportFromFrame(frame, state) {
  const event = new Event('message')

  Object.defineProperties(event, {
    source: { value: frame.contentWindow },
    data: { value: { source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.STATE, ...state } },
  })

  act(() => window.dispatchEvent(event))
}

describe('VideoStudio in production', () => {
  const VERSION_URL = `${VIDEO_URL}/versions`
  const BUNDLE = '<!doctype html><html><body><div id="stage"></div></body></html>'

  beforeEach(() => {
    let created = 0
    URL.createObjectURL = vi.fn(() => {
      created += 1
      return `blob:file-${created}`
    })
    URL.revokeObjectURL = vi.fn()
  })

  it('shows the wait in the queue and stops it from the header', async () => {
    const user = userEvent.setup()
    const queued = { ...readyVersionFixture, status: 'queued', previewReady: false, hasVideo: false }
    const cancelled = { ...queued, status: 'cancelled' }
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([queued], { queuePosition: 2 }) }),
      [`POST ${VIDEO_URL}/cancel`]: respond({ video: productionVideo([cancelled]) }),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(
      await screen.findByText('Another video is being generated. Yours starts in about 30 min.')
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stop' }))

    expect(await screen.findByText('This version was cancelled.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(callsTo('POST', `${VIDEO_URL}/cancel`)).toHaveLength(1)
  })

  it('follows the generation with the steps, the contact sheets and the notes', async () => {
    const running = {
      ...readyVersionFixture,
      status: 'running',
      phase: 'composing',
      progress: 35,
      step: 'Checking the reading time of every caption',
      events: [{ at: '2026-10-30T10:12:00Z', text: 'Wrote the scenes of the intro' }],
      frames: [{ id: 11, times: [0, 3, 6], createdAt: '2026-10-30T10:13:00Z' }],
      previewReady: false,
      hasVideo: false,
    }
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([running]) }),
      [`GET ${VIDEO_URL}/frames/11`]: respondBlob('png'),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    const steps = await screen.findByRole('list', { name: 'Generation steps' })
    expect(within(steps).getByText('Composing')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Wrote the scenes of the intro')).toBeInTheDocument()
    expect(await screen.findByAltText('Contact sheet of 0:00–0:06 · 3 frames')).toHaveAttribute('src', 'blob:file-1')
    expect(screen.getByRole('heading', { name: 'Checking the reading time of every caption' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Video progress' })).toHaveAttribute('aria-valuenow', '35')
    expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeEnabled()
    expect(callsTo('GET', `${VERSION_URL}/1/preview`)).toHaveLength(0)
  })

  it('adds a change written while a version is made to the next version', async () => {
    const user = userEvent.setup()
    const running = {
      ...readyVersionFixture,
      status: 'running',
      phase: 'composing',
      previewReady: false,
      hasVideo: false,
    }
    const kept = productionVideo([running], {
      pendingRequest: 'Slower outro',
      messages: [{ id: 9, role: 'user', content: 'Slower outro', version: null, createdAt: '2026-10-30T10:14:00Z' }],
    })

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([running], { pendingRequest: null }) }),
      [`POST ${VIDEO_URL}/messages`]: respond({ video: kept }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'Slower outro')
    await user.click(screen.getByRole('button', { name: 'Add to the next version' }))

    expect(await screen.findByText('Added to the next version: it starts as soon as version 1 is ready.')).toBeVisible()
    expect(screen.getByText('Slower outro')).toBeInTheDocument()
    expect(callsTo('POST', `${VIDEO_URL}/messages`)).toHaveLength(1)
    expect(JSON.parse(callsTo('POST', `${VIDEO_URL}/messages`)[0][1].body)).toEqual({
      text: 'Slower outro',
      attachments: [],
      instants: [],
    })
  })

  it('comments on the second the preview shows and sends that instant with the message', async () => {
    const user = userEvent.setup()
    const ready = {
      ...readyVersionFixture,
      scenes: [
        { id: 'hook', title: 'Hook', start: 0, end: 20 },
        { id: 'send', title: 'Send', start: 20, end: 30 },
      ],
    }
    const sentInstant = { version: 1, second: 22, scene: { id: null, title: 'Send' } }
    const answered = productionVideo([ready], {
      messages: [
        {
          id: 9,
          role: 'user',
          content: 'Bigger title here',
          version: 2,
          attachments: [],
          instants: [sentInstant],
          createdAt: '2026-10-30T10:44:00Z',
        },
      ],
    })

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([ready]) }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
      [`POST ${VIDEO_URL}/messages`]: respond({ video: answered }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    const frame = await screen.findByTitle('Live preview of version 1')

    const postMessage = vi.spyOn(frame.contentWindow, 'postMessage').mockImplementation(() => {})

    reportFromFrame(frame, { time: 21.97, playing: true })
    await user.click(screen.getByRole('button', { name: 'Comment at 0:21' }))
    reportFromFrame(frame, { time: 22.04, playing: false })

    expect(postMessage).toHaveBeenCalledTimes(1)
    expect(postMessage).toHaveBeenCalledWith({ source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.PAUSE }, '*')
    expect(await screen.findByRole('list', { name: 'Instants in this message' })).toHaveTextContent('0:22Send')
    expect(screen.getByRole('button', { name: 'Comment in this message at 0:22' })).toBeInTheDocument()

    const conversation = screen.getByRole('region', { name: 'Conversation' })

    await user.type(within(conversation).getByRole('textbox', { name: 'Message' }), 'Bigger title here')
    await user.click(within(conversation).getByRole('button', { name: 'Send' }))

    expect(await screen.findByRole('list', { name: 'Instants this message comments on' })).toHaveTextContent('0:22Send')
    expect(screen.queryByRole('list', { name: 'Instants in this message' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sent comment at 0:22' })).toBeInTheDocument()
    expect(callsTo('POST', `${VIDEO_URL}/messages`)).toHaveLength(1)
    expect(JSON.parse(callsTo('POST', `${VIDEO_URL}/messages`)[0][1].body)).toEqual({
      text: 'Bigger title here',
      attachments: [],
      instants: [{ version: 1, second: 22 }],
    })
  })

  it('plays the live preview of a ready version while its MP4 exports, and still takes a change', async () => {
    const exporting = {
      ...readyVersionFixture,
      hasVideo: false,
      export: { status: 'running', progress: 60, etaSeconds: 120, error: null },
    }

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([exporting]) }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    const frame = await screen.findByTitle('Live preview of version 1')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
    expect(frame).toHaveAttribute('srcdoc', BUNDLE)
    expect(screen.getByRole('progressbar', { name: 'Export progress' })).toHaveAttribute('aria-valuenow', '60')
    expect(screen.getByText('Exporting version 1')).toBeInTheDocument()
    expect(screen.getByText('About 2 min left')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeEnabled()
  })

  it('plays an exported version live and downloads its MP4, fetched with the token, only when asked', async () => {
    const user = userEvent.setup()
    const saved = []

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordClick() {
      saved.push({ href: this.getAttribute('href'), download: this.download })
    })
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([readyVersionFixture]) }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
      [`GET ${VERSION_URL}/1/video`]: respondBlob('mp4'),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(await screen.findByTitle('Live preview of version 1')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Version' })).toBeNull()
    expect(callsTo('GET', `${VERSION_URL}/1/video`)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Download MP4' }))

    expect(callsTo('GET', `${VERSION_URL}/1/video`)).toHaveLength(1)
    expect(callsTo('GET', `${VERSION_URL}/1/video`)[0][1].headers.Authorization).toBe('Bearer tok')
    expect(saved).toEqual([{ href: 'blob:file-1', download: 'email-templates-v1.mp4' }])
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:file-1')
  })

  it('switches versions and exports an old version again', async () => {
    const user = userEvent.setup()
    const latest = { ...readyVersionFixture, version: 3 }
    const second = { ...readyVersionFixture, version: 2 }
    const first = { ...readyVersionFixture, hasVideo: false }
    const exporting = { ...first, export: { ...first.export, status: 'queued' } }

    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([latest, second, first]) }),
      [`GET ${VERSION_URL}/3/preview`]: respond({ html: BUNDLE }),
      [`GET ${VERSION_URL}/2/preview`]: respond({ html: BUNDLE }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
      [`POST ${VERSION_URL}/1/export`]: respond({ video: productionVideo([latest, second, exporting]) }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(await screen.findByTitle('Live preview of version 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download MP4' })).toBeEnabled()

    const picker = screen.getByRole('group', { name: 'Version' })

    expect(
      within(picker)
        .getAllByRole('button')
        .map(button => button.textContent)
    ).toEqual(['Version 1', 'Version 2', 'Version 3'])
    expect(within(picker).getByRole('button', { name: 'Version 3' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(picker).getByRole('button', { name: 'Version 2' }))
    expect(await screen.findByTitle('Live preview of version 2')).toBeInTheDocument()
    expect(within(picker).getByRole('button', { name: 'Version 2' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(picker).getByRole('button', { name: 'Version 1' }))
    expect(await screen.findByTitle('Live preview of version 1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download MP4' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Export MP4' }))

    expect(callsTo('POST', `${VERSION_URL}/1/export`)).toHaveLength(1)
    expect(await screen.findByText('Exporting version 1')).toBeInTheDocument()
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByTitle('Live preview of version 1')).toBeInTheDocument()
  })

  it('copies a public link to the version', async () => {
    const user = userEvent.setup()
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([readyVersionFixture]) }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
      [`POST ${VERSION_URL}/1/share`]: respond({ url: '/api/share/videos/abc123' }),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Copy link' }))

    expect(await screen.findByDisplayValue(`${window.location.origin}/api/share/videos/abc123`)).toBeInTheDocument()
    expect(callsTo('POST', `${VERSION_URL}/1/share`)).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByDisplayValue(`${window.location.origin}/api/share/videos/abc123`)).toBeNull()
  })

  it('creates a variant with the requested change and opens it', async () => {
    const user = userEvent.setup()
    const variantId = 'b1c2d3e4-5f60-4a71-8b92-c3d4e5f60718'
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([readyVersionFixture]) }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
      [`POST ${VIDEO_URL}/variants`]: respond({ video: { ...storyboardVideoFixture, id: variantId } }, 201),
    })
    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}`]}>
        <Routes>
          <Route path={`/videos/${VIDEO_ID}`} element={<VideoStudio id={VIDEO_ID} />} />
          <Route path={`/videos/${variantId}`} element={<p>Variant studio</p>} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Make a variant' }))

    const dialog = screen.getByRole('dialog', { name: 'Create a variant' })
    await user.type(within(dialog).getByRole('textbox', { name: 'What should change?' }), 'Brand it for Acme')
    await user.click(within(dialog).getByRole('button', { name: 'Create variant' }))

    expect(await screen.findByText('Variant studio')).toBeInTheDocument()
    expect(JSON.parse(callsTo('POST', `${VIDEO_URL}/variants`)[0][1].body)).toEqual({ request: 'Brand it for Acme' })
  })

  it('shows a failed variant request inside the dialog and keeps it open', async () => {
    const user = userEvent.setup()
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([readyVersionFixture]) }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
      [`POST ${VIDEO_URL}/variants`]: respond({ error: 'Failed to create the variant.' }, 500),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Make a variant' }))

    const dialog = screen.getByRole('dialog', { name: 'Create a variant' })
    await user.type(within(dialog).getByRole('textbox', { name: 'What should change?' }), 'Brand it for Acme')
    await user.click(within(dialog).getByRole('button', { name: 'Create variant' }))

    expect(await within(dialog).findByText('Failed to create the variant.')).toHaveClass('alert', 'alert--error')
    expect(screen.getByRole('dialog', { name: 'Create a variant' })).toBeInTheDocument()
    expect(callsTo('POST', `${VIDEO_URL}/variants`)).toHaveLength(1)
  })

  it('shows why a version failed and retries it', async () => {
    const user = userEvent.setup()
    const failed = {
      ...readyVersionFixture,
      status: 'failed',
      error: 'The page failed to boot.',
      previewReady: false,
      hasVideo: false,
    }
    const retried = { ...failed, status: 'queued', error: null }
    mockApi({
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([failed]) }),
      [`POST ${VERSION_URL}/1/retry`]: respond({ video: productionVideo([retried], { queuePosition: 1 }) }, 202),
    })
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    expect(await screen.findByText('The page failed to boot.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(
      await screen.findByText('Another video is being generated. Yours starts in about 15 min.')
    ).toBeInTheDocument()
    expect(callsTo('POST', `${VERSION_URL}/1/retry`)).toHaveLength(1)
  })

  it('keeps polling while an older version exports under a ready latest one until its MP4 is ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const latest = { ...readyVersionFixture, version: 2 }
    const first = { ...readyVersionFixture, hasVideo: false }
    const exporting = { ...first, export: { status: 'running', progress: 40, etaSeconds: null, error: null } }
    const routes = {
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([latest, first]) }),
      [`GET ${VERSION_URL}/2/preview`]: respond({ html: BUNDLE }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
      [`POST ${VERSION_URL}/1/export`]: respond({ video: productionVideo([latest, exporting]) }, 202),
    }
    mockApi(routes)
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Version 1' }))
    await user.click(await screen.findByRole('button', { name: 'Export MP4' }))
    expect(await screen.findByText('Exporting version 1')).toBeInTheDocument()
    expect(screen.getByText('40%')).toBeInTheDocument()

    routes[`GET ${VIDEO_URL}`] = respond({ video: productionVideo([latest, { ...first, hasVideo: true }]) })
    await vi.advanceTimersByTimeAsync(2000)

    expect(await screen.findByRole('button', { name: 'Download MP4' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeEnabled()
    expect(screen.queryByText('Exporting version 1')).toBeNull()
    vi.useRealTimers()
  })

  it('polls the video and shows the preview as soon as the version is composed, without an MP4', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const composing = {
      ...readyVersionFixture,
      status: 'running',
      phase: 'composing',
      previewReady: false,
      hasVideo: false,
    }
    const composed = { ...composing, status: 'ready', phase: null, previewReady: true }
    const routes = {
      [`GET ${VIDEO_URL}`]: respond({ video: productionVideo([composing]) }),
      [`GET ${VERSION_URL}/1/preview`]: respond({ html: BUNDLE }),
    }
    mockApi(routes)
    render(
      <MemoryRouter>
        <VideoStudio id={VIDEO_ID} />
      </MemoryRouter>
    )
    expect(await screen.findByText('The frames Soporti reviews appear here as it composes.')).toBeInTheDocument()

    routes[`GET ${VIDEO_URL}`] = respond({ video: productionVideo([composed]) })
    await vi.advanceTimersByTimeAsync(2000)

    expect(await screen.findByTitle('Live preview of version 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export MP4' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeEnabled()
    expect(callsTo('GET', VIDEO_URL)).toHaveLength(2)
    vi.useRealTimers()
  })
})
