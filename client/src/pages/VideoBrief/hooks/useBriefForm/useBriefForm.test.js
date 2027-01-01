import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useBriefForm } from './useBriefForm.js'
import { pullRequestSourceFixture } from '../../__fixtures__/pull-request.js'

const VIDEO = { id: '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601' }
const TYPING_PAUSE_MS = 800
const UNAVAILABLE = 'Soporti cannot open that pull request.'
const HAND_PICKED_REPOS = ['acme/api', 'acme/ui', 'acme/docs', 'acme/admin', 'acme/mobile']
const LINK = 'https://example.com/acme/shop/pull/482'
const LINK_AS_CLIP = `${LINK} as a clip`
const LINK_ON_ACCOUNT_PAGE = `${LINK} on the account page`
const OTHER_LINK = 'https://example.com/acme/shop/pull/9'
const TOUR_IDEA = 'A quick tour of the shop'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function serve({ suggestion = null, source = null, sourceError = null, suggestionStatus = 200 } = {}) {
  return vi.fn(async url => {
    if (url === '/api/videos/brief-suggestion') return respond({ suggestion, source, sourceError }, suggestionStatus)

    return respond({ video: VIDEO }, 201)
  })
}

function suggestionRequests() {
  return global.fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body).idea])
}

function creationCalls() {
  return global.fetch.mock.calls.filter(([url]) => url === '/api/videos')
}

function createdBrief() {
  const [call] = creationCalls()

  return JSON.parse(call[1].body).brief
}

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useBriefForm', () => {
  it('starts from the defaults without errors', () => {
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    expect(result.current.fields).toEqual({
      idea: '',
      repos: [],
      path: '',
      audience: 'customers',
      language: 'en',
      format: '16:9',
      durationSeconds: 30,
      pace: 'relaxed',
      voiceover: false,
    })
    expect(result.current.errors).toEqual({})
    expect(result.current.ideaError).toBeNull()
    expect(result.current.lockedRepo).toBeNull()
  })

  it('validates only after the first submit', async () => {
    global.fetch = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    await act(() => result.current.submit([]))

    expect(result.current.errors).toEqual({
      idea: 'Say what you want to show.',
      repos: 'Pick at least one repo.',
    })
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('toggles repos in and out of the selection', () => {
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.toggleRepo('acme/shop'))
    act(() => result.current.toggleRepo('acme/api'))
    act(() => result.current.toggleRepo('acme/shop'))

    expect(result.current.fields.repos).toEqual(['acme/api'])
  })

  it('posts the brief with the attachments in the contract shape', async () => {
    global.fetch = serve()

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea('Reports'))
    act(() => result.current.toggleRepo('acme/shop'))
    act(() => result.current.setField('path', '   '))
    await act(() =>
      result.current.submit([
        { name: 'spec.pdf', text: 'Rules', truncated: true },
        { name: 'logo.png', imageId: 'img-1' },
      ])
    )

    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(VIDEO)
    expect(creationCalls()).toHaveLength(1)
    expect(createdBrief()).toMatchObject({
      path: null,
      attachments: [
        { name: 'spec.pdf', text: 'Rules' },
        { name: 'logo.png', imageId: 'img-1' },
      ],
    })
  })

  it('asks for a voiceover only when it is switched on', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ video: VIDEO }, 201))

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.setField('idea', 'Reports'))
    act(() => result.current.toggleRepo('acme/shop'))
    await act(() => result.current.submit([]))
    act(() => result.current.setField('voiceover', true))
    await act(() => result.current.submit([]))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).brief.voiceover).toBe(false)
    expect(JSON.parse(global.fetch.mock.calls[1][1].body).brief.voiceover).toBe(true)
  })

  it('exposes the server error', async () => {
    global.fetch = vi.fn(async url => {
      if (url === '/api/videos/brief-suggestion') return respond({ suggestion: null })

      return respond({ error: 'Invalid brief.' }, 400)
    })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea('Reports'))
    act(() => result.current.toggleRepo('acme/shop'))
    await act(() => result.current.submit([]))

    expect(result.current.error).toBe('Invalid brief.')
    expect(result.current.submitting).toBe(false)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('fills in the fields the idea implies once the typing stops', async () => {
    vi.useFakeTimers()
    global.fetch = serve({
      suggestion: { fields: { repos: ['acme/shop'], format: '9:16', durationSeconds: 45 }, candidates: [] },
    })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.setIdea('A 45 s vertical tour of the shop'))

    expect(result.current.isFilling).toBe(true)

    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(result.current.fields).toMatchObject({
      idea: 'A 45 s vertical tour of the shop',
      repos: ['acme/shop'],
      format: '9:16',
      durationSeconds: 45,
      pace: 'relaxed',
    })
    expect(result.current.isFilling).toBe(false)
    expect(result.current.isFilledIn).toBe(true)
  })

  it('never changes again a field the person changed by hand', async () => {
    vi.useFakeTimers()
    global.fetch = serve({
      suggestion: { fields: { repos: ['acme/shop'], format: '9:16', durationSeconds: 45 }, candidates: [] },
    })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.setField('format', '1:1'))
    act(() => result.current.toggleRepo('acme/api'))
    act(() => result.current.setIdea('A 45 s vertical tour of the shop'))
    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(result.current.fields).toMatchObject({ repos: ['acme/api'], format: '1:1', durationSeconds: 45 })
  })

  it('keeps the filled-in note while one filled-in option is left and drops it once the person set them all', async () => {
    vi.useFakeTimers()
    global.fetch = serve({ suggestion: { fields: { format: '9:16', durationSeconds: 45 }, candidates: [] } })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.setIdea('A 45 s vertical tour of the shop'))
    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(result.current.isFilledIn).toBe(true)

    act(() => result.current.setField('format', '1:1'))

    expect(result.current.isFilledIn).toBe(true)

    act(() => result.current.setField('durationSeconds', 30))

    expect(result.current.isFilledIn).toBe(false)
    expect(result.current.fields).toMatchObject({ format: '1:1', durationSeconds: 30 })
  })

  it('asks right away when a link is pasted', async () => {
    global.fetch = serve({ suggestion: { fields: {}, candidates: [] } })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea('https://example.com/acme/shop/pull/7'))
    await act(async () => result.current.setIdea('https://example.com/acme/shop/pull/7'))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ idea: 'https://example.com/acme/shop/pull/7' })
  })

  it('waits for the deduction before it creates the video', async () => {
    global.fetch = serve({ suggestion: { fields: { repos: ['acme/shop'], pace: 'fast' }, candidates: [] } })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea(TOUR_IDEA))
    await act(() => result.current.submit([]))

    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual(['/api/videos/brief-suggestion', '/api/videos'])
    expect(createdBrief()).toMatchObject({ idea: TOUR_IDEA, repos: ['acme/shop'], pace: 'fast' })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(VIDEO)
  })

  it('asks which repo it is about instead of picking one when it hesitates', async () => {
    global.fetch = serve({ suggestion: { fields: {}, candidates: ['acme/shop', 'acme/ui'] } })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea('The buttons'))
    await act(() => result.current.submit([]))

    expect(result.current.candidates).toEqual(['acme/shop', 'acme/ui'])
    expect(result.current.fields.repos).toEqual([])
    expect(result.current.errors.repos).toBe('Pick at least one repo.')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('drops the repo question and the filled-in note of a sentence as soon as the sentence changes', async () => {
    global.fetch = serve({ suggestion: { fields: { format: '9:16' }, candidates: ['acme/shop', 'acme/ui'] } })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea('https://example.com/buttons'))
    await act(async () => result.current.setIdea('https://example.com/buttons'))

    expect(result.current.candidates).toEqual(['acme/shop', 'acme/ui'])
    expect(result.current.isFilledIn).toBe(true)

    act(() => result.current.setIdea(''))

    expect(result.current.candidates).toEqual([])
    expect(result.current.isNoRepoMatch).toBe(false)
    expect(result.current.isFilledIn).toBe(false)
  })

  it('says when no repo fits until the person picks one', async () => {
    global.fetch = serve({ suggestion: { fields: {}, candidates: [] } })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea('https://example.com'))
    await act(async () => result.current.setIdea('https://example.com'))

    expect(result.current.isNoRepoMatch).toBe(true)

    act(() => result.current.toggleRepo('acme/shop'))

    expect(result.current.isNoRepoMatch).toBe(false)
  })

  it('shows the pull request the idea links to, ticks its repo when nothing was deduced, and creates the video', async () => {
    global.fetch = serve({ source: pullRequestSourceFixture })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))

    expect(result.current.source).toEqual({ card: pullRequestSourceFixture, error: null })
    expect(result.current.lockedRepo).toBe(pullRequestSourceFixture.repo)
    expect(result.current.fields).toMatchObject({ repos: ['acme/shop'], format: '16:9' })

    await act(() => result.current.submit([]))

    expect(result.current.errors).toEqual({})
    expect(createdBrief()).toMatchObject({ idea: LINK, repos: ['acme/shop'] })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(VIDEO)
  })

  it('puts back the defaults when a later answer deduces nothing, and keeps the repo of the pull request', async () => {
    global.fetch = serve({
      suggestion: { fields: { repos: ['acme/shop'], format: '9:16' }, candidates: [] },
      source: pullRequestSourceFixture,
    })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))

    expect(result.current.fields).toMatchObject({ repos: ['acme/shop'], format: '9:16' })

    global.fetch = serve({ source: pullRequestSourceFixture })

    act(() => result.current.pasteIdea(LINK_AS_CLIP))
    await act(async () => result.current.setIdea(LINK_AS_CLIP))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/videos/brief-suggestion', expect.anything())
    expect(result.current.fields).toMatchObject({ repos: ['acme/shop'], format: '16:9' })
  })

  it('keeps the repo of the pull request ticked when it is toggled, and with the next answer for its link', async () => {
    global.fetch = serve({ suggestion: { fields: {}, candidates: [] }, source: pullRequestSourceFixture })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))
    act(() => result.current.toggleRepo('acme/shop'))

    expect(result.current.fields.repos).toEqual(['acme/shop'])

    act(() => result.current.pasteIdea(LINK_ON_ACCOUNT_PAGE))
    await act(async () => result.current.setIdea(LINK_ON_ACCOUNT_PAGE))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body).idea])).toEqual([
      ['/api/videos/brief-suggestion', LINK],
      ['/api/videos/brief-suggestion', LINK_ON_ACCOUNT_PAGE],
    ])
    expect(result.current.fields.repos).toEqual(['acme/shop'])
  })

  it('forgets the pull request as soon as the idea holds no link', async () => {
    global.fetch = serve({ source: pullRequestSourceFixture })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))
    act(() => result.current.setIdea('Recurring orders'))

    expect(result.current.source).toEqual({ card: null, error: null })
  })

  it('forgets the card of a pull request as soon as another link replaces it, even when its answer fails', async () => {
    global.fetch = serve({ source: pullRequestSourceFixture })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))
    act(() => result.current.setIdea(LINK_ON_ACCOUNT_PAGE))

    expect(result.current.source.card).toEqual(pullRequestSourceFixture)

    global.fetch = serve({ suggestionStatus: 500 })

    act(() => result.current.pasteIdea(OTHER_LINK))
    await act(async () => result.current.setIdea(OTHER_LINK))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/videos/brief-suggestion', expect.anything())
    expect(result.current.source).toEqual({ card: null, error: null })
  })

  it('forgets the card when any link of the idea changes, not only the first one', async () => {
    global.fetch = serve({ source: pullRequestSourceFixture })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))
    const idea = `https://example.com/docs and ${LINK}`

    act(() => result.current.pasteIdea(idea))
    await act(async () => result.current.setIdea(idea))
    act(() => result.current.setIdea('https://example.com/docs and https://example.com/acme/shop/pull/48'))

    expect(result.current.source).toEqual({ card: null, error: null })
  })

  it('ticks the repo of the pull request even when repos were picked by hand', async () => {
    global.fetch = serve({
      suggestion: { fields: { repos: ['acme/shop'] }, candidates: [] },
      source: pullRequestSourceFixture,
    })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.toggleRepo('acme/api'))
    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))

    expect(result.current.fields.repos).toEqual(['acme/shop', 'acme/api'])
  })

  it('leaves five repos picked by hand as they are and asks to make room for the pull request', async () => {
    global.fetch = serve({
      suggestion: { fields: { repos: ['acme/shop'] }, candidates: [] },
      source: pullRequestSourceFixture,
    })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    for (const repo of HAND_PICKED_REPOS) act(() => result.current.toggleRepo(repo))
    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))
    await act(() => result.current.submit([]))

    expect(result.current.fields.repos).toEqual(HAND_PICKED_REPOS)
    expect(result.current.errors.repos).toBe("Pick at most 5 repos, counting the pull request's.")
    expect(global.fetch.mock.calls.filter(([url]) => url === '/api/videos')).toHaveLength(0)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('ticks the repo of the pull request as soon as the person makes room among five repos picked by hand', async () => {
    global.fetch = serve({ source: pullRequestSourceFixture })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    for (const repo of HAND_PICKED_REPOS) act(() => result.current.toggleRepo(repo))
    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))
    act(() => result.current.toggleRepo('acme/mobile'))

    expect(result.current.fields.repos).toEqual(['acme/shop', 'acme/api', 'acme/ui', 'acme/docs', 'acme/admin'])

    await act(() => result.current.submit([]))

    expect(creationCalls()).toHaveLength(1)
    expect(createdBrief().repos).toEqual(['acme/shop', 'acme/api', 'acme/ui', 'acme/docs', 'acme/admin'])
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(VIDEO)
  })

  it('creates the video with what the person changed while Create waited for the answer', async () => {
    let answerSuggestion

    global.fetch = vi.fn(url => {
      if (url !== '/api/videos/brief-suggestion') return Promise.resolve(respond({ video: VIDEO }, 201))

      return new Promise(resolve => {
        answerSuggestion = () => {
          resolve(respond({ suggestion: { fields: { repos: ['acme/shop'] }, candidates: [] }, source: null }))
        }
      })
    })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea(TOUR_IDEA))

    let created

    act(() => {
      created = result.current.submit([])
    })
    act(() => result.current.setField('format', '1:1'))
    await act(async () => {
      answerSuggestion()
      await created
    })

    expect(creationCalls()).toHaveLength(1)
    expect(createdBrief()).toMatchObject({ idea: TOUR_IDEA, repos: ['acme/shop'], format: '1:1' })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(VIDEO)
  })

  it('says why the link of the idea cannot be opened before Create is pressed', async () => {
    global.fetch = serve({ sourceError: UNAVAILABLE })

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea(OTHER_LINK))
    await act(async () => result.current.setIdea(OTHER_LINK))

    expect(result.current.errors).toEqual({})
    expect(result.current.ideaError).toBe(UNAVAILABLE)
  })

  it('does not create the video while the pull request of the idea cannot be opened', async () => {
    global.fetch = serve({ sourceError: UNAVAILABLE })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea('https://example.com/other/secret/pull/1'))
    act(() => result.current.toggleRepo('acme/shop'))
    await act(() => result.current.submit([]))

    expect(result.current.source.error).toBe(UNAVAILABLE)
    expect(result.current.errors.idea).toBe(UNAVAILABLE)
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual(['/api/videos/brief-suggestion'])
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('keeps the repo of the card on screen ticked when the request for the same link fails', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        respond({ suggestion: { fields: { format: '9:16' }, candidates: [] }, source: pullRequestSourceFixture })
      )
      .mockResolvedValueOnce(respond({ error: 'Failed to fill in the brief.' }, 500))
      .mockResolvedValueOnce(respond({ video: VIDEO }, 201))

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.pasteIdea(LINK))
    await act(async () => result.current.setIdea(LINK))
    act(() => result.current.pasteIdea(LINK_AS_CLIP))
    await act(async () => result.current.setIdea(LINK_AS_CLIP))

    expect(result.current.source.card).toEqual(pullRequestSourceFixture)
    expect(result.current.fields).toMatchObject({ repos: ['acme/shop'], format: '16:9' })

    await act(() => result.current.submit([]))

    expect(global.fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body).idea ?? null])).toEqual([
      ['/api/videos/brief-suggestion', LINK],
      ['/api/videos/brief-suggestion', LINK_AS_CLIP],
      ['/api/videos', null],
    ])
    expect(createdBrief()).toMatchObject({ repos: ['acme/shop'], format: '16:9' })
  })

  it('puts back the defaults deduced from an earlier sentence when the new one deduces nothing', async () => {
    const vertical = { suggestion: { fields: { repos: ['acme/shop'], format: '9:16' }, candidates: [] } }

    vi.useFakeTimers()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(vertical))
      .mockResolvedValueOnce(respond({ error: 'Failed to fill in the brief.' }, 500))
      .mockResolvedValueOnce(respond(vertical))

    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    act(() => result.current.setField('pace', 'fast'))
    act(() => result.current.setIdea('A vertical tour of the shop'))
    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(result.current.fields).toMatchObject({ repos: ['acme/shop'], format: '9:16', pace: 'fast' })

    act(() => result.current.setIdea('A wide tour of the reports'))
    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(suggestionRequests()).toEqual([
      ['/api/videos/brief-suggestion', 'A vertical tour of the shop'],
      ['/api/videos/brief-suggestion', 'A wide tour of the reports'],
    ])
    expect(result.current.fields).toMatchObject({ repos: [], format: '16:9', pace: 'fast' })

    act(() => result.current.setIdea('A vertical tour of the shop'))
    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(suggestionRequests()[2]).toEqual(['/api/videos/brief-suggestion', 'A vertical tour of the shop'])
    expect(result.current.fields).toMatchObject({ repos: ['acme/shop'], format: '9:16', pace: 'fast' })

    act(() => result.current.setIdea(''))

    expect(result.current.fields).toMatchObject({ idea: '', repos: [], format: '16:9', pace: 'fast' })
  })

  it('creates no video when the page is left while it waits for the deduction', async () => {
    let answerSuggestion

    global.fetch = vi.fn(url => {
      if (url !== '/api/videos/brief-suggestion') return Promise.resolve(respond({ video: VIDEO }, 201))

      return new Promise(resolve => {
        answerSuggestion = resolve
      })
    })

    const onSaved = vi.fn()
    const { result, unmount } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea('Reports'))
    act(() => result.current.toggleRepo('acme/shop'))

    let submitted

    act(() => {
      submitted = result.current.submit([])
    })
    unmount()
    answerSuggestion(respond({ suggestion: null }))
    await act(() => submitted)

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/videos/brief-suggestion')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('creates the video by hand when the deduction fails', async () => {
    global.fetch = serve({ suggestionStatus: 500 })

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved }))

    act(() => result.current.setIdea('Reports'))
    act(() => result.current.toggleRepo('acme/shop'))
    await act(() => result.current.submit([]))

    expect(creationCalls()).toHaveLength(1)
    expect(createdBrief()).toMatchObject({ idea: 'Reports', repos: ['acme/shop'], format: '16:9' })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(VIDEO)
  })
})

describe('useBriefForm on a saved brief', () => {
  const SAVED_BRIEF = {
    idea: 'Share a report',
    repos: ['acme/shop'],
    path: 'apps/web',
    audience: 'sales',
    language: 'es',
    format: '9:16',
    durationSeconds: 45,
    pace: 'fast',
    attachments: [{ name: 'logo.png', imageId: '11111111-1111-4111-8111-111111111111' }],
    voiceover: true,
  }
  const SAVED_VIDEO = { ...VIDEO, brief: SAVED_BRIEF, storyboard: null, versions: [] }
  const PULL_REQUEST_VIDEO = {
    ...SAVED_VIDEO,
    brief: {
      ...SAVED_BRIEF,
      idea: LINK,
      repos: ['acme/shop', 'acme/api'],
      source: { kind: 'pull-request', repo: 'acme/shop', number: 482 },
    },
  }
  const EDITED_VIDEO = { ...SAVED_VIDEO, stage: 'drafting' }

  function editCalls() {
    return global.fetch.mock.calls.filter(
      ([url, init]) => url === `/api/videos/${VIDEO.id}/brief` && init.method === 'PUT'
    )
  }

  it('starts from the saved brief', () => {
    const { result } = renderHook(() =>
      useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn(), video: SAVED_VIDEO })
    )

    expect(result.current.fields).toEqual({
      idea: 'Share a report',
      repos: ['acme/shop'],
      path: 'apps/web',
      audience: 'sales',
      language: 'es',
      format: '9:16',
      durationSeconds: 45,
      pace: 'fast',
      voiceover: true,
    })
    expect(result.current.lockedRepo).toBeNull()
  })

  it('never deduces the options again when the idea changes', async () => {
    vi.useFakeTimers()
    global.fetch = vi.fn()

    const { result } = renderHook(() =>
      useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn(), video: SAVED_VIDEO })
    )

    act(() => result.current.setIdea('Export a report'))
    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.fields).toMatchObject({ idea: 'Export a report', audience: 'sales', pace: 'fast' })
    expect(result.current.isFilling).toBe(false)
  })

  it('keeps the repo of the pull request locked while the idea keeps its link', () => {
    const { result } = renderHook(() =>
      useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn(), video: PULL_REQUEST_VIDEO })
    )

    expect(result.current.lockedRepo).toBe('acme/shop')

    act(() => result.current.setIdea(LINK_AS_CLIP))

    expect(result.current.lockedRepo).toBe('acme/shop')

    act(() => result.current.setIdea(OTHER_LINK))

    expect(result.current.lockedRepo).toBeNull()
  })

  it('tells the page which steps it reaches, why saving should wait and whether the brief has a voiceover', () => {
    const storyboard = { ...SAVED_VIDEO, stage: 'storyboard', status: 'storyboard' }
    const making = { ...SAVED_VIDEO, stage: 'production', status: 'running' }
    const { result, rerender } = renderHook(
      ({ video }) => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn(), video }),
      { initialProps: { video: storyboard } }
    )

    expect(result.current.steps).toEqual(['storyboard'])
    expect(result.current.busyWarning).toBeNull()
    expect(result.current.canSpeak).toBe(true)

    rerender({ video: making })

    expect(result.current.steps).toEqual(['storyboard', 'video'])
    expect(result.current.busyWarning).toBe(
      'A version of the video is being made. Save your changes once it is ready, or stop it from the video.'
    )

    rerender({ video: { ...SAVED_VIDEO, stage: 'drafting', status: 'drafting' } })

    expect(result.current.busyWarning).toBe('Soporti is drafting the storyboard. Save your changes once it is ready.')
  })

  it('blocks saving a change to a voiced brief while no voice can read it, until the voiceover is off', () => {
    const { result } = renderHook(() =>
      useBriefForm({
        token: 'tok',
        onLogout: vi.fn(),
        onSaved: vi.fn(),
        video: SAVED_VIDEO,
        attachments: SAVED_BRIEF.attachments,
        speechReady: false,
      })
    )

    expect(result.current.canSpeak).toBe(true)
    expect(result.current.isSaveBlocked).toBe(false)

    act(() => result.current.setField('pace', 'relaxed'))

    expect(result.current.isSaveBlocked).toBe(true)
    expect(result.current.edit.notice).toBe(
      'You changed the pace. No voice is set up to read the voiceover now: turn the voiceover off to save, or ask an admin to set one up in /admin → Voice.'
    )

    act(() => result.current.setField('voiceover', false))

    expect(result.current.isSaveBlocked).toBe(false)
    expect(result.current.saveLabel).toBe('Save')
  })

  it('offers no steps, no warning and no saved voiceover for a new video', () => {
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved: vi.fn() }))

    expect(result.current.steps).toEqual([])
    expect(result.current.busyWarning).toBeNull()
    expect(result.current.canSpeak).toBe(false)
  })

  it('saves the whole edited brief and hands over the video the server returns', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ video: EDITED_VIDEO }, 202))

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved, video: SAVED_VIDEO }))

    act(() => result.current.setField('audience', 'developers'))
    act(() => result.current.toggleRepo('acme/api'))
    await act(() =>
      result.current.submit([...SAVED_BRIEF.attachments, { name: 'spec.pdf', text: 'Rules', truncated: true }])
    )

    expect(editCalls()).toHaveLength(1)
    expect(JSON.parse(editCalls()[0][1].body).brief).toEqual({
      idea: 'Share a report',
      repos: ['acme/shop', 'acme/api'],
      path: 'apps/web',
      audience: 'developers',
      language: 'es',
      format: '9:16',
      durationSeconds: 45,
      pace: 'fast',
      attachments: [...SAVED_BRIEF.attachments, { name: 'spec.pdf', text: 'Rules' }],
      voiceover: true,
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(EDITED_VIDEO)
  })

  it('sends nothing and hands back the video as it is when nothing changed', async () => {
    global.fetch = vi.fn()

    const onSaved = vi.fn()
    const { result } = renderHook(() =>
      useBriefForm({
        token: 'tok',
        onLogout: vi.fn(),
        onSaved,
        video: SAVED_VIDEO,
        attachments: SAVED_BRIEF.attachments,
      })
    )

    act(() => result.current.setField('path', ' /apps/web/ '))

    expect(result.current.edit.changes).toEqual([])
    expect(result.current.saveLabel).toBe('Back to storyboard')

    await act(() => result.current.submit(SAVED_BRIEF.attachments))

    expect(global.fetch).not.toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(SAVED_VIDEO)
  })

  it('shows why the server refused the change and keeps what was written', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'The storyboard is still being drafted.' }, 409))

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved, video: SAVED_VIDEO }))

    act(() => result.current.setField('durationSeconds', 60))
    await act(() => result.current.submit(SAVED_BRIEF.attachments))

    expect(editCalls()).toHaveLength(1)
    expect(JSON.parse(editCalls()[0][1].body).brief).toEqual({ ...SAVED_BRIEF, durationSeconds: 60 })
    expect(result.current.error).toBe('The storyboard is still being drafted.')
    expect(result.current.fields.durationSeconds).toBe(60)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('sends nothing while the edited brief is incomplete', async () => {
    global.fetch = vi.fn()

    const onSaved = vi.fn()
    const { result } = renderHook(() => useBriefForm({ token: 'tok', onLogout: vi.fn(), onSaved, video: SAVED_VIDEO }))

    act(() => result.current.setIdea('  '))
    act(() => result.current.toggleRepo('acme/shop'))
    await act(() => result.current.submit(SAVED_BRIEF.attachments))

    expect(result.current.errors).toEqual({ idea: 'Say what you want to show.', repos: 'Pick at least one repo.' })
    expect(global.fetch).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
