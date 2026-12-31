import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useStoryboardEditor } from './useStoryboardEditor.js'
import { storyboardVideoFixture } from '../../__fixtures__/video.js'
import { STORYBOARD_SAVE_STATUS } from '../../../../constants.js'

const SAVE_DELAY_MS = 800

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function savedVideo(texts) {
  const scenes = storyboardVideoFixture.storyboard.scenes.map((scene, index) => {
    return { ...scene, onScreenText: texts[index] }
  })

  return { ...storyboardVideoFixture, storyboard: { ...storyboardVideoFixture.storyboard, scenes } }
}

function retitle(text) {
  return scenes => scenes.map(scene => (scene.id === 'hook' ? { ...scene, onScreenText: text } : scene))
}

function sentScenes(call) {
  return JSON.parse(call[1].body).scenes
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useStoryboardEditor', () => {
  it('shows an edit at once and saves it shortly after the typing stops', async () => {
    const saved = savedVideo(['Emails in your voice', 'Live in minutes'])

    global.fetch = vi.fn().mockResolvedValue(respond({ video: saved }))
    const onVideo = vi.fn()

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo, onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Emails in your')))
    act(() => result.current.edit(retitle('Emails in your voice')))

    expect(result.current.scenes[0].onScreenText).toBe('Emails in your voice')
    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.SAVING)
    expect(global.fetch).not.toHaveBeenCalled()

    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(`/api/videos/${storyboardVideoFixture.id}/storyboard`)
    expect(sentScenes(global.fetch.mock.calls[0])).toEqual([
      { id: 'hook', onScreenText: 'Emails in your voice', durationSeconds: 6 },
      { id: 'send', onScreenText: 'Live in minutes', durationSeconds: 24 },
    ])
    expect(onVideo).toHaveBeenCalledTimes(1)
    expect(onVideo).toHaveBeenCalledWith(saved)
    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.SAVED)
  })

  it('gives the length of the scenes on screen, before they are saved', () => {
    global.fetch = vi.fn()

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    expect(result.current.durationSeconds).toBe(30)

    act(() => {
      result.current.edit(scenes => {
        return scenes.map(scene => (scene.id === 'hook' ? { ...scene, durationSeconds: 4 } : scene))
      })
    })

    expect(result.current.durationSeconds).toBe(28)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('keeps what is being typed when the video is read again from the server', () => {
    const onVideo = vi.fn()

    global.fetch = vi.fn()

    const { result, rerender } = renderHook(
      ({ video }) => useStoryboardEditor({ token: 'tok', video, onVideo, onLogout: vi.fn() }),
      { initialProps: { video: storyboardVideoFixture } }
    )

    act(() => result.current.edit(retitle('Typing')))
    rerender({ video: { ...storyboardVideoFixture, updatedAt: '2026-10-30T10:02:00Z' } })

    expect(result.current.scenes[0].onScreenText).toBe('Typing')
  })

  it('saves at once when asked to flush, and says whether it worked', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ video: savedVideo(['Now', 'Live in minutes']) }))

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Now')))

    let saved

    await act(async () => {
      saved = await result.current.flush()
    })

    expect(saved).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(sentScenes(global.fetch.mock.calls[0])[0].onScreenText).toBe('Now')
  })

  it('runs an action once the edits are saved, and not at all when they cannot be', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Failed to save the storyboard.' }, 500))
      .mockResolvedValueOnce(respond({ video: savedVideo(['Then', 'Live in minutes']) }))
    const action = vi.fn().mockResolvedValue('done')

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Then')))

    let outcome

    await act(async () => {
      outcome = await result.current.saveThen(action)
    })

    expect(outcome).toBe(false)
    expect(action).not.toHaveBeenCalled()

    await act(async () => {
      outcome = await result.current.saveThen(action)
    })

    expect(outcome).toBe('done')
    expect(action).toHaveBeenCalledTimes(1)
    expect(action).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(sentScenes(global.fetch.mock.calls[1])[0].onScreenText).toBe('Then')
  })

  it('ignores edits and a second action while an action saves and runs', async () => {
    const answers = []

    global.fetch = vi.fn(() => {
      return new Promise(resolve => {
        answers.push(resolve)
      })
    })
    const action = vi.fn().mockResolvedValue('done')

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Approved')))

    let first
    let second

    await act(async () => {
      first = result.current.saveThen(action)
      second = await result.current.saveThen(action)
    })
    act(() => result.current.edit(retitle('Too late')))

    expect(second).toBe(false)
    expect(result.current.isBusy).toBe(true)
    expect(result.current.scenes[0].onScreenText).toBe('Approved')

    await act(async () => {
      answers[0](respond({ video: savedVideo(['Approved', 'Live in minutes']) }))
      await first
    })

    expect(action).toHaveBeenCalledTimes(1)
    expect(action).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(sentScenes(global.fetch.mock.calls[0])[0].onScreenText).toBe('Approved')
    expect(result.current.isBusy).toBe(false)
  })

  it('has nothing to flush when nothing changed', async () => {
    global.fetch = vi.fn()

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    let saved

    await act(async () => {
      saved = await result.current.flush()
    })

    expect(saved).toBe(true)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('keeps a failed edit on screen, says why and saves it again when asked', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Failed to save the storyboard.' }, 500))
      .mockResolvedValueOnce(respond({ video: savedVideo(['Kept', 'Live in minutes']) }))
    const onVideo = vi.fn()

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo, onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Kept')))
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.FAILED)
    expect(result.current.error).toBe('Failed to save the storyboard.')
    expect(result.current.scenes[0].onScreenText).toBe('Kept')
    expect(onVideo).not.toHaveBeenCalled()

    let saved

    await act(async () => {
      saved = await result.current.flush()
    })

    expect(saved).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(sentScenes(global.fetch.mock.calls[1])[0].onScreenText).toBe('Kept')
    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.SAVED)
    expect(result.current.error).toBeNull()
  })

  it('logs out instead of showing an error when the session expired', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized' }, 401))
    const onLogout = vi.fn()

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout })
    })

    act(() => result.current.edit(retitle('Late')))
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.error).toBeNull()
  })

  it('saves what is still waiting when the studio closes', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ video: savedVideo(['Bye', 'Live in minutes']) }))

    const { result, unmount } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Bye')))
    unmount()
    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(sentScenes(global.fetch.mock.calls[0])[0].onScreenText).toBe('Bye')
  })

  it('saves a failed edit again when the studio closes', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Failed to save the storyboard.' }, 500))
      .mockResolvedValueOnce(respond({ video: savedVideo(['Not lost', 'Live in minutes']) }))

    const { result, unmount } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Not lost')))
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))
    unmount()
    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(sentScenes(global.fetch.mock.calls[1])[0].onScreenText).toBe('Not lost')
  })

  it('waits for every edit queued behind a slow save before a flush says it is saved', async () => {
    const answers = []

    global.fetch = vi.fn(() => {
      return new Promise(resolve => {
        answers.push(resolve)
      })
    })

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video: storyboardVideoFixture, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('First')))
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))
    act(() => result.current.edit(retitle('Second')))
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    let saved
    let flushing

    act(() => {
      flushing = result.current.flush().then(value => {
        saved = value
      })
    })
    await act(async () => {
      answers[0](respond({ video: savedVideo(['First', 'Live in minutes']) }))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(sentScenes(global.fetch.mock.calls[1])[0].onScreenText).toBe('Second')
    expect(saved).toBeUndefined()

    await act(async () => {
      answers[1](respond({ video: savedVideo(['Second', 'Live in minutes']) }))
      await flushing
    })

    expect(saved).toBe(true)
    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.SAVED)
  })

  it('drops an edit still waiting when Soporti starts drafting the storyboard again', async () => {
    global.fetch = vi.fn()
    const drafting = { ...storyboardVideoFixture, stage: 'drafting', status: 'drafting' }
    const redrafted = savedVideo(['Redrafted', 'From scratch'])

    const { result, rerender } = renderHook(
      ({ video }) => useStoryboardEditor({ token: 'tok', video, onVideo: vi.fn(), onLogout: vi.fn() }),
      { initialProps: { video: storyboardVideoFixture } }
    )

    act(() => result.current.edit(retitle('Lost in the redraft')))
    rerender({ video: drafting })
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.IDLE)

    rerender({ video: redrafted })

    let saved

    await act(async () => {
      saved = await result.current.flush()
    })

    expect(result.current.scenes.map(scene => scene.onScreenText)).toEqual(['Redrafted', 'From scratch'])
    expect(saved).toBe(true)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('forgets a save refused because the storyboard is being drafted again', async () => {
    let answer

    global.fetch = vi.fn(() => {
      return new Promise(resolve => {
        answer = resolve
      })
    })
    const drafting = { ...storyboardVideoFixture, stage: 'drafting', status: 'drafting' }

    const { result, rerender } = renderHook(
      ({ video }) => useStoryboardEditor({ token: 'tok', video, onVideo: vi.fn(), onLogout: vi.fn() }),
      { initialProps: { video: storyboardVideoFixture } }
    )

    act(() => result.current.edit(retitle('Refused')))
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))
    rerender({ video: drafting })
    await act(async () => {
      answer(respond({ error: 'The storyboard is still being drafted.' }, 409))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.IDLE)
    expect(result.current.error).toBeNull()

    rerender({ video: storyboardVideoFixture })

    let saved

    await act(async () => {
      saved = await result.current.flush()
    })

    expect(saved).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(sentScenes(global.fetch.mock.calls[0])[0].onScreenText).toBe('Refused')
  })

  it('shows the saved storyboard and edits nothing once the video is in production', async () => {
    const video = { ...storyboardVideoFixture, stage: 'production', status: 'ready' }

    global.fetch = vi.fn()

    const { result } = renderHook(() => {
      return useStoryboardEditor({ token: 'tok', video, onVideo: vi.fn(), onLogout: vi.fn() })
    })

    act(() => result.current.edit(retitle('Too late')))
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(result.current.isEditable).toBe(false)
    expect(result.current.scenes.map(scene => scene.onScreenText)).toEqual(
      storyboardVideoFixture.storyboard.scenes.map(scene => scene.onScreenText)
    )
    expect(result.current.status).toBe(STORYBOARD_SAVE_STATUS.IDLE)
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
