import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useScheduleDrafts } from '../useScheduleDrafts/useScheduleDrafts.js'
import { useScheduleEditor } from './useScheduleEditor.js'

const SCHEDULE = {
  id: 3,
  title: 'Digest',
  question: 'Failed payments',
  sources: ['yolo'],
  profile: 'support',
  frequency: 'daily',
  hour: 9,
  minute: 0,
  weekday: null,
  monthDay: null,
  timezone: 'UTC',
  paused: false,
}

function ok(body = {}) {
  return { ok: true, status: 200, json: async () => body }
}

function useEditorWithDrafts({ schedule = SCHEDULE, onChanged = vi.fn(), onDeleted = vi.fn(), onLogout = vi.fn() }) {
  const drafts = useScheduleDrafts()

  return { drafts, editor: useScheduleEditor({ token: 'tok', schedule, drafts, onLogout, onChanged, onDeleted }) }
}

function requestOf(call) {
  const [url, options] = call
  return { url, method: options.method, body: options.body ? JSON.parse(options.body) : undefined }
}

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue(ok())
})

describe('useScheduleEditor', () => {
  it('saves the trimmed draft, reloads the list and forgets the draft', async () => {
    const onChanged = vi.fn()
    const { result } = renderHook(() => useEditorWithDrafts({ onChanged }))

    act(() => result.current.editor.update({ question: '  Open PRs  ', frequency: 'weekdays' }))
    await act(async () => {
      await result.current.editor.save()
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(requestOf(global.fetch.mock.calls[0])).toMatchObject({
      url: expect.stringContaining('/api/schedules/3'),
      method: 'PUT',
      body: { question: 'Open PRs', frequency: 'weekdays', title: 'Digest', sources: ['yolo'] },
    })
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(result.current.editor.isDirty).toBe(false)
    expect(result.current.editor.isSavedNoticeVisible).toBe(true)
  })

  it('does not save a draft without a question', async () => {
    const { result } = renderHook(() => useEditorWithDrafts({}))

    act(() => result.current.editor.update({ question: '  ' }))
    await act(async () => {
      await result.current.editor.save()
    })

    expect(result.current.editor.problem).toBe('Write the question first.')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('keeps the draft and shows the error when saving fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Nope.' }) })
    const { result } = renderHook(() => useEditorWithDrafts({}))

    act(() => result.current.editor.update({ minute: 30 }))
    await act(async () => {
      await result.current.editor.save()
    })

    expect(result.current.editor.isDirty).toBe(true)
    expect(result.current.editor.error).toBe('Nope.')
  })

  it('saves with the keyboard shortcut', async () => {
    const { result } = renderHook(() => useEditorWithDrafts({}))
    act(() => result.current.editor.update({ minute: 30 }))

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true }))
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(requestOf(global.fetch.mock.calls[0]).body.minute).toBe(30)
  })

  it('runs the saved schedule right away', async () => {
    const { result } = renderHook(() => useEditorWithDrafts({}))

    await act(async () => {
      await result.current.editor.runNow()
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(requestOf(global.fetch.mock.calls[0])).toMatchObject({
      url: expect.stringContaining('/api/schedules/3/run'),
      method: 'POST',
    })
  })

  it('saves unsaved changes before running so the run uses them', async () => {
    const { result } = renderHook(() => useEditorWithDrafts({}))
    act(() => result.current.editor.update({ question: 'Open PRs' }))

    await act(async () => {
      await result.current.editor.runNow()
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(requestOf(global.fetch.mock.calls[0]).method).toBe('PUT')
    expect(requestOf(global.fetch.mock.calls[1]).url).toContain('/api/schedules/3/run')
  })

  it('pauses an active schedule and resumes a paused one', async () => {
    const { result } = renderHook(() => useEditorWithDrafts({}))
    await act(async () => {
      await result.current.editor.togglePaused()
    })
    const paused = renderHook(() => useEditorWithDrafts({ schedule: { ...SCHEDULE, paused: true } }))
    await act(async () => {
      await paused.result.current.editor.togglePaused()
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(requestOf(global.fetch.mock.calls[0])).toMatchObject({ method: 'PATCH', body: { paused: true } })
    expect(requestOf(global.fetch.mock.calls[1])).toMatchObject({ method: 'PATCH', body: { paused: false } })
  })

  it('deletes the schedule and hands its id back without reloading the list first', async () => {
    const onDeleted = vi.fn()
    const onChanged = vi.fn()
    const { result } = renderHook(() => useEditorWithDrafts({ onDeleted, onChanged }))

    await act(async () => {
      await result.current.editor.remove()
    })

    expect(requestOf(global.fetch.mock.calls[0])).toMatchObject({ method: 'DELETE' })
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledWith(3)
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('logs out instead of showing an error on a 401', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })
    const onLogout = vi.fn()
    const onDeleted = vi.fn()
    const { result } = renderHook(() => useEditorWithDrafts({ onLogout, onDeleted }))

    await act(async () => {
      await result.current.editor.remove()
    })

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onDeleted).not.toHaveBeenCalled()
    expect(result.current.editor.error).toBeNull()
  })
})
