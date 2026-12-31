import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useVideoTimeline } from './useVideoTimeline.js'

describe('useVideoTimeline', () => {
  it('splits the instants of one version into the ones of the message being written and the ones already sent', () => {
    const messages = [
      { role: 'user', instants: [{ version: 2, second: 14, scene: null }] },
      {
        role: 'user',
        instants: [
          { version: 2, second: 22, scene: null },
          { version: 1, second: 5, scene: null },
        ],
      },
    ]
    const drafts = [
      { version: 2, second: 22, scene: null },
      { version: 1, second: 3, scene: null },
    ]

    const { result } = renderHook(() => {
      return useVideoTimeline({ messages, drafts, version: 2, scenes: [], time: 0, duration: 40 })
    })

    expect(result.current).toEqual({
      draft: [{ version: 2, second: 22, scene: null, at: 0.55 }],
      sent: [{ version: 2, second: 14, scene: null, at: 0.35 }],
      hasPins: true,
      currentScene: null,
    })
  })

  it('takes the scene playing, the last one past its end, and keeps a pin past the end at the end', () => {
    const scenes = [
      { id: 'hook', start: 0, end: 6, title: 'Hook' },
      { id: 'send', start: 6, end: 30, title: 'Send' },
    ]
    const drafts = [{ version: 1, second: 31, scene: null }]

    const { result, rerender } = renderHook(
      ({ time }) => {
        return useVideoTimeline({ messages: [], drafts, version: 1, scenes, time, duration: 30 })
      },
      { initialProps: { time: 3 } }
    )

    expect(result.current.currentScene).toEqual(scenes[0])
    expect(result.current.draft).toEqual([{ version: 1, second: 31, scene: null, at: 1 }])

    rerender({ time: 31 })

    expect(result.current.currentScene).toEqual(scenes[1])
  })

  it('says there are no pins when no instant belongs to the version', () => {
    const { result } = renderHook(() => {
      return useVideoTimeline({
        messages: [],
        drafts: [{ version: 1, second: 3, scene: null }],
        version: 2,
        scenes: [],
        time: 0,
        duration: 30,
      })
    })

    expect(result.current.hasPins).toBe(false)
  })
})
