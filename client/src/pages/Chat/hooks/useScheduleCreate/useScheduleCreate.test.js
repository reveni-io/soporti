import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useScheduleDrafts } from '../useScheduleDrafts/useScheduleDrafts.js'
import { useScheduleCreate } from './useScheduleCreate.js'

const DEFAULTS = { sources: ['yolo'], profile: 'tech' }

function useCreateWithDrafts(onCreated) {
  const drafts = useScheduleDrafts()

  return {
    drafts,
    create: useScheduleCreate({ token: 'tok', defaults: DEFAULTS, drafts, onLogout: vi.fn(), onCreated }),
  }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useScheduleCreate', () => {
  it('starts empty and asks for a question', () => {
    const { result } = renderHook(() => useCreateWithDrafts(vi.fn()))

    expect(result.current.create.draft).toMatchObject({ question: '', sources: ['yolo'], profile: 'tech' })
    expect(result.current.create.problem).toBe('Write the question first.')
  })

  it('fills the draft from an example', () => {
    const { result } = renderHook(() => useCreateWithDrafts(vi.fn()))

    act(() =>
      result.current.create.pickExample({ title: 'Digest', question: 'Q', frequency: 'hourly', hour: 9, minute: 15 })
    )

    expect(result.current.create.draft).toMatchObject({
      title: 'Digest',
      question: 'Q',
      frequency: 'hourly',
      minute: 15,
    })
    expect(result.current.drafts.drafts.new.question).toBe('Q')
  })

  it('creates the schedule, forgets the draft and hands back the new schedule', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ schedule: { id: 9 } }) })
    const onCreated = vi.fn()
    const { result } = renderHook(() => useCreateWithDrafts(onCreated))
    act(() => result.current.create.update({ question: ' Open PRs ' }))

    await act(async () => {
      await result.current.create.create()
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/schedules')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toMatchObject({ question: 'Open PRs', sources: ['yolo'], profile: 'tech' })
    expect(onCreated).toHaveBeenCalledWith({ id: 9 })
    expect(result.current.drafts.drafts).toEqual({})
  })

  it('keeps the draft and shows the error when the creation fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ error: 'You can only have 20 scheduled queries.' }),
    })
    const onCreated = vi.fn()
    const { result } = renderHook(() => useCreateWithDrafts(onCreated))
    act(() => result.current.create.update({ question: 'Open PRs' }))

    await act(async () => {
      await result.current.create.create()
    })

    expect(result.current.create.error).toBe('You can only have 20 scheduled queries.')
    expect(result.current.drafts.drafts.new.question).toBe('Open PRs')
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('does not send a draft without a question', async () => {
    global.fetch = vi.fn()
    const { result } = renderHook(() => useCreateWithDrafts(vi.fn()))

    await act(async () => {
      await result.current.create.create()
    })

    expect(global.fetch).not.toHaveBeenCalled()
  })
})
