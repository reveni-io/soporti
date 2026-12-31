import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/video-versions.js', () => ({ listInstantVersions: vi.fn() }))

const { listInstantVersions } = await import('../db/video-versions.js')
const { parseInstants, resolveInstants } = await import('./instants.js')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('parseInstants', () => {
  it('takes no instants when none are sent', () => {
    expect(parseInstants(undefined)).toEqual({ value: [] })
    expect(parseInstants(null)).toEqual({ value: [] })
  })

  it('keeps the version and the second, rounded to a tenth', () => {
    expect(
      parseInstants([
        { version: 2, second: 22.4813 },
        { version: 1, second: 0 },
      ])
    ).toEqual({
      value: [
        { version: 2, second: 22.5 },
        { version: 1, second: 0 },
      ],
    })
  })

  it.each([
    ['a value that is not a list', { version: 1, second: 2 }, 'Instants must be a list.'],
    [
      'more than five',
      Array.from({ length: 6 }, (_, second) => ({ version: 1, second })),
      'Comment on at most 5 instants in one message.',
    ],
    [
      'a version that is not a positive integer',
      [{ version: 0, second: 2 }],
      'Every instant needs the number of a version and a second of it.',
    ],
    [
      'a negative second',
      [{ version: 1, second: -1 }],
      'Every instant needs the number of a version and a second of it.',
    ],
    [
      'a second that is not a number',
      [{ version: 1, second: '2' }],
      'Every instant needs the number of a version and a second of it.',
    ],
    [
      'the same instant twice',
      [
        { version: 1, second: 2.01 },
        { version: 1, second: 2 },
      ],
      'Each instant goes once in a message.',
    ],
  ])('refuses %s', (_label, value, error) => {
    expect(parseInstants(value)).toEqual({ error })
  })
})

describe('resolveInstants', () => {
  it('looks nothing up when the message has no instants', async () => {
    expect(await resolveInstants({ id: 'video-1' }, [])).toEqual({ value: [] })
    expect(listInstantVersions).not.toHaveBeenCalled()
  })

  it('gives each instant the scene of the storyboard it was made with, the last one past its end', async () => {
    const storyboard = {
      scenes: [
        { id: 'hook', start: 0, end: 4, title: 'Hook' },
        { id: 'export', start: 4, end: 10, title: 'Export' },
      ],
    }
    const video = {
      id: 'video-1',
      storyboard: { scenes: [{ id: 'redrafted', start: 0, end: 30, title: 'Redrafted' }] },
    }

    listInstantVersions.mockResolvedValue([{ id: 41, version: 1, previewReady: true, durationMs: 10_500, storyboard }])

    const result = await resolveInstants(video, [
      { version: 1, second: 1.5 },
      { version: 1, second: 4 },
      { version: 1, second: 10.2 },
    ])

    expect(listInstantVersions).toHaveBeenCalledTimes(1)
    expect(listInstantVersions).toHaveBeenCalledWith('video-1')
    expect(result).toEqual({
      value: [
        { version: 1, second: 1.5, scene: { id: 'hook', title: 'Hook' } },
        { version: 1, second: 4, scene: { id: 'export', title: 'Export' } },
        { version: 1, second: 10.2, scene: { id: 'export', title: 'Export' } },
      ],
    })
  })

  it('gives a scene stored without an id the id the storyboard shows for it', async () => {
    const storyboard = {
      scenes: [
        { start: 0, end: 4, title: 'Hook' },
        { start: 4, end: 10, title: 'Export' },
      ],
    }

    listInstantVersions.mockResolvedValue([{ id: 41, version: 1, previewReady: true, durationMs: 10_500, storyboard }])

    expect(await resolveInstants({ id: 'video-1' }, [{ version: 1, second: 5 }])).toEqual({
      value: [{ version: 1, second: 5, scene: { id: 'scene-2', title: 'Export' } }],
    })
  })

  it('leaves the scene out for a version made before versions kept their storyboard', async () => {
    listInstantVersions.mockResolvedValue([
      { id: 41, version: 1, previewReady: true, durationMs: 10_500, storyboard: null },
    ])

    expect(await resolveInstants({ id: 'video-1' }, [{ version: 1, second: 1.5 }])).toEqual({
      value: [{ version: 1, second: 1.5, scene: null }],
    })
  })

  it.each([
    ['a video without versions', [], 'This video has no version to comment on yet.'],
    [
      'a version that does not exist',
      [{ id: 41, version: 1, previewReady: true, durationMs: 10_500, storyboard: null }],
      'Version 3 of this video does not exist.',
    ],
    [
      'a version that is not ready',
      [{ id: 41, version: 3, previewReady: false, durationMs: null, storyboard: null }],
      'Version 3 is not ready yet. Comment on it once it is.',
    ],
    [
      'a second past the end',
      [{ id: 41, version: 3, previewReady: true, durationMs: 7000, storyboard: null }],
      'Version 3 lasts 7 s: 8 s is past its end.',
    ],
  ])('refuses an instant of %s', async (_label, versions, error) => {
    listInstantVersions.mockResolvedValue(versions)

    expect(await resolveInstants({ id: 'video-1' }, [{ version: 3, second: 8 }])).toEqual({ error })
  })
})
