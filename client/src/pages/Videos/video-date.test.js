import { describe, it, expect } from 'vitest'
import { describeVideoDate } from './video-date.js'

const NOW = new Date('2026-12-30T12:00:00Z')

describe('describeVideoDate', () => {
  it('says when a video being made started', () => {
    const video = { status: 'running', startedAt: '2026-12-30T11:57:00Z', updatedAt: '2026-12-30T11:00:00Z' }

    expect(describeVideoDate(video, NOW)).toEqual({ text: 'Started 3 min ago', dateTime: '2026-12-30T11:57:00Z' })
  })

  it('says when a queued version was asked for', () => {
    const video = { status: 'queued', startedAt: '2026-12-30T11:59:40Z', updatedAt: '2026-12-30T10:00:00Z' }

    expect(describeVideoDate(video, NOW).text).toBe('Started just now')
  })

  it('starts a storyboard being written when the video was last updated', () => {
    const video = { status: 'drafting', startedAt: null, updatedAt: '2026-12-30T10:00:00Z' }

    expect(describeVideoDate(video, NOW)).toEqual({ text: 'Started 2 h ago', dateTime: '2026-12-30T10:00:00Z' })
  })

  it('says when a storyboard to check was edited', () => {
    const video = { status: 'storyboard', startedAt: null, updatedAt: '2026-12-30T11:00:00Z' }

    expect(describeVideoDate(video, NOW).text).toBe('Edited 1 h ago')
  })

  it('counts days once a day has passed', () => {
    expect(describeVideoDate({ status: 'storyboard', updatedAt: '2026-12-29T11:00:00Z' }, NOW).text).toBe(
      'Edited 1 day ago'
    )
    expect(describeVideoDate({ status: 'storyboard', updatedAt: '2026-12-26T11:00:00Z' }, NOW).text).toBe(
      'Edited 4 days ago'
    )
  })

  it('gives the day of a finished video', () => {
    expect(describeVideoDate({ status: 'ready', updatedAt: '2026-12-30T09:00:00Z' }, NOW)).toEqual({
      text: 'Today',
      dateTime: '2026-12-30T09:00:00Z',
    })
    expect(describeVideoDate({ status: 'failed', updatedAt: '2026-12-22T12:00:00Z' }, NOW).text).toBe('22 December')
  })

  it('adds the year to a day of another year', () => {
    expect(describeVideoDate({ status: 'ready', updatedAt: '2025-12-22T12:00:00Z' }, NOW).text).toBe('22 December 2025')
  })
})
