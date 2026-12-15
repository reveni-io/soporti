import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useScheduleDrafts } from '../useScheduleDrafts/useScheduleDrafts.js'
import { useRoutineEditor } from './useRoutineEditor.js'

const ROUTINE = {
  id: 9,
  title: 'Queue review',
  instruction: 'Review the new tickets.',
  frequency: 'weekdays',
  hour: 17,
  minute: 0,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
  paused: false,
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function writes() {
  return global.fetch.mock.calls.map(([url, options]) => ({ url, method: options.method, body: options.body }))
}

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue(respond({ ok: true }))
})

describe('useRoutineEditor', () => {
  it('starts clean, from the routine', () => {
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    expect(result.current.editor.isDirty).toBe(false)
    expect(result.current.editor.draft).toMatchObject({ title: 'Queue review', hour: 17 })
    expect(result.current.editor.problem).toBeNull()
  })

  it('does not count the default day of a recurring routine as a change', () => {
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ runDate: '2031-01-01' }))

    expect(result.current.editor.isDirty).toBe(false)
  })

  it('saves the edits with the time zone and no date for a recurring routine, then reloads', async () => {
    const onChanged = vi.fn()
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: onChanged,
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ title: ' Morning sweep ', hour: 8, timezone: 'UTC' }))
    await act(async () => {
      await result.current.editor.save()
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [write] = writes()
    expect(write.url).toBe('/api/bots/3/routines/9')
    expect(write.method).toBe('PUT')
    expect(JSON.parse(write.body)).toEqual({
      title: 'Morning sweep',
      instruction: 'Review the new tickets.',
      input: null,
      frequency: 'weekdays',
      hour: 8,
      minute: 0,
      weekday: 1,
      monthDay: 1,
      timezone: 'UTC',
      date: null,
    })
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(result.current.editor.isDirty).toBe(false)
    expect(result.current.editor.isSavedNoticeVisible).toBe(true)
  })

  it('sends the day of a one-off routine as its date', async () => {
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: { ...ROUTINE, frequency: 'once', runDate: '2026-12-02' },
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ runDate: '2026-12-05' }))
    await act(async () => {
      await result.current.editor.save()
    })

    expect(JSON.parse(writes()[0].body)).toMatchObject({ frequency: 'once', date: '2026-12-05' })
  })

  it('does not save while there is a problem', async () => {
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ title: '' }))
    let isSaved
    await act(async () => {
      isSaved = await result.current.editor.save()
    })

    expect(isSaved).toBe(false)
    expect(result.current.editor.problem).toBe('Give the routine a title.')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('keeps the draft and exposes the error when the save fails', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Nope.' }, 400))
    const onChanged = vi.fn()
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: onChanged,
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ title: 'Other' }))
    await act(async () => {
      await result.current.editor.save()
    })

    expect(result.current.editor.error).toBe('Nope.')
    expect(result.current.editor.isDirty).toBe(true)
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('runs now without saving when nothing changed', async () => {
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    await act(async () => {
      await result.current.editor.runNow()
    })

    expect(writes().map(({ method, url }) => `${method} ${url}`)).toEqual(['POST /api/bots/3/routines/9/run'])
  })

  it('saves first and then runs when there are unsaved changes', async () => {
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ title: 'Other' }))
    await act(async () => {
      await result.current.editor.runNow()
    })

    expect(writes().map(({ method, url }) => `${method} ${url}`)).toEqual([
      'PUT /api/bots/3/routines/9',
      'POST /api/bots/3/routines/9/run',
    ])
  })

  it('does not run when the save before it fails', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Nope.' }, 400))
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ title: 'Other' }))
    await act(async () => {
      await result.current.editor.runNow()
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('pauses and resumes', async () => {
    const { result, rerender } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    await act(async () => {
      await result.current.editor.togglePaused()
    })

    expect(JSON.parse(writes()[0].body)).toEqual({ paused: true })
    expect(writes()[0].method).toBe('PATCH')
    rerender()
  })

  it('deletes, forgets its draft and tells it was deleted without reloading', async () => {
    const onChanged = vi.fn()
    const onDeleted = vi.fn()
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: onChanged,
        onDeleted: onDeleted,
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ title: 'Other' }))
    await act(async () => {
      await result.current.editor.remove()
    })

    expect(writes()).toHaveLength(1)
    expect(writes()[0]).toMatchObject({ url: '/api/bots/3/routines/9', method: 'DELETE' })
    expect(onChanged).not.toHaveBeenCalled()
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledWith(9)
    expect(result.current.editor.isDirty).toBe(false)
  })

  it('does not tell it was deleted when the delete fails', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 500))
    const onDeleted = vi.fn()
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: onDeleted,
      })
      return { drafts, editor }
    })

    await act(async () => {
      await result.current.editor.remove()
    })

    expect(onDeleted).not.toHaveBeenCalled()
  })

  it('saves on Ctrl+S', async () => {
    const { result } = renderHook(() => {
      const drafts = useScheduleDrafts()
      const editor = useRoutineEditor({
        token: 'tok',
        botId: 3,
        routine: ROUTINE,
        drafts,
        onLogout: vi.fn(),
        onChanged: vi.fn(),
        onDeleted: vi.fn(),
      })
      return { drafts, editor }
    })

    act(() => result.current.editor.update({ title: 'Other' }))
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true }))
    })

    expect(writes().map(({ method }) => method)).toEqual(['PUT'])
  })
})
