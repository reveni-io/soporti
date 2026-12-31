import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useTimelineInstants } from './useTimelineInstants.js'

describe('useTimelineInstants', () => {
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

    const { result } = renderHook(() => useTimelineInstants({ messages, drafts, version: 2 }))

    expect(result.current).toEqual({
      draft: [{ version: 2, second: 22, scene: null }],
      sent: [{ version: 2, second: 14, scene: null }],
    })
  })
})
