import { describe, it, expect } from 'vitest'
import { ZENDESK_LOOK_BACK_MS } from '../constants.js'
import { windowStart } from './trigger-window.js'

describe('windowStart', () => {
  it('looks back from the checkpoint but not to before the flow started watching, and always covers what came since the checkpoint', () => {
    const since = new Date('2026-12-21T09:00:00Z')
    const watchedLongAgo = { watchedSince: new Date('2026-12-20T09:00:00Z'), lookBackMs: ZENDESK_LOOK_BACK_MS }
    const watchedLately = { watchedSince: new Date('2026-12-21T08:56:00Z'), lookBackMs: ZENDESK_LOOK_BACK_MS }
    const watchedAfter = { watchedSince: new Date('2026-12-21T09:30:00Z'), lookBackMs: ZENDESK_LOOK_BACK_MS }

    expect(windowStart(since, watchedLongAgo)).toEqual(new Date('2026-12-21T08:50:00Z'))
    expect(windowStart(since, watchedLately)).toEqual(new Date('2026-12-21T08:56:00Z'))
    expect(windowStart(since, watchedAfter)).toEqual(since)
  })
})
