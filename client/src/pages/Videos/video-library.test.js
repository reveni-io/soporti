import { describe, it, expect } from 'vitest'
import { buildLibrary, videoGroup, VIDEO_GROUPS } from './video-library.js'

function video(overrides) {
  return {
    id: 'a',
    title: 'Recurring orders',
    status: 'ready',
    format: '16:9',
    repos: ['acme/shop'],
    parentVideoId: null,
    previewVersion: 1,
    ...overrides,
  }
}

function titlesOf(library) {
  return library.map(group => [group.title, group.items.map(item => item.video.title)])
}

describe('videoGroup', () => {
  it.each(['drafting', 'storyboard', 'queued', 'running'])('puts a %s video in progress', status => {
    expect(videoGroup(video({ status, previewVersion: null }))).toBe(VIDEO_GROUPS.IN_PROGRESS)
  })

  it('keeps a new version of a finished video in progress while it is made', () => {
    expect(videoGroup(video({ status: 'running', previewVersion: 1 }))).toBe(VIDEO_GROUPS.IN_PROGRESS)
  })

  it('puts a finished video ready to watch', () => {
    expect(videoGroup(video({ status: 'ready' }))).toBe(VIDEO_GROUPS.READY)
  })

  it.each(['failed', 'cancelled'])('puts a %s video with a version to watch ready to watch', status => {
    expect(videoGroup(video({ status, previewVersion: 2 }))).toBe(VIDEO_GROUPS.READY)
  })

  it.each(['failed', 'cancelled'])('keeps a %s video with nothing to watch in progress', status => {
    expect(videoGroup(video({ status, previewVersion: null }))).toBe(VIDEO_GROUPS.IN_PROGRESS)
  })
})

describe('buildLibrary', () => {
  it('lists what is in progress before what is ready, in the order of the list', () => {
    const videos = [
      video({ id: 'a', title: 'Team invitations', status: 'ready' }),
      video({ id: 'b', title: 'Dark mode', status: 'running', previewVersion: null }),
      video({ id: 'c', title: 'Monthly report', status: 'ready' }),
      video({ id: 'd', title: 'Search', status: 'storyboard', previewVersion: null }),
    ]

    expect(titlesOf(buildLibrary(videos, ''))).toEqual([
      ['In progress', ['Dark mode', 'Search']],
      ['Ready to watch', ['Team invitations', 'Monthly report']],
    ])
  })

  it('leaves out an empty group', () => {
    expect(titlesOf(buildLibrary([video({ title: 'Monthly report' })], ''))).toEqual([
      ['Ready to watch', ['Monthly report']],
    ])
  })

  it('finds a video by its title without minding case or accents', () => {
    const videos = [
      video({ id: 'a', title: 'Café menu' }),
      video({ id: 'b', title: 'Resume builder' }),
      video({ id: 'c', title: 'Monthly report' }),
    ]

    expect(titlesOf(buildLibrary(videos, '  CAFE '))).toEqual([['Ready to watch', ['Café menu']]])
    expect(titlesOf(buildLibrary(videos, 'RÉSUMÉ'))).toEqual([['Ready to watch', ['Resume builder']]])
  })

  it('finds a video by one of its repos and hides the groups left empty', () => {
    const videos = [
      video({ id: 'a', title: 'Dark mode', status: 'running', previewVersion: null, repos: ['acme/web'] }),
      video({ id: 'b', title: 'Monthly report', repos: ['acme/shop', 'acme/api'] }),
    ]

    expect(titlesOf(buildLibrary(videos, 'acme/api'))).toEqual([['Ready to watch', ['Monthly report']]])
  })

  it('returns no group when nothing matches', () => {
    expect(buildLibrary([video({})], 'invoices')).toEqual([])
  })

  it('names the other formats of the variants that can be watched on the card of the original, once each', () => {
    const videos = [
      video({ id: 'tall', title: 'Invitations tall', format: '9:16', parentVideoId: 'square' }),
      video({ id: 'square', title: 'Invitations square', format: '1:1', parentVideoId: 'wide' }),
      video({ id: 'square-2', title: 'Invitations square 2', format: '1:1', parentVideoId: 'wide' }),
      video({ id: 'wide-2', title: 'Invitations wide', format: '16:9', parentVideoId: 'wide' }),
      video({ id: 'draft', title: 'Invitations draft', format: '9:16', parentVideoId: 'wide', previewVersion: null }),
      video({ id: 'wide', title: 'Invitations', format: '16:9' }),
    ]

    const items = buildLibrary(videos, '').flatMap(group => group.items)
    const alsoFormats = Object.fromEntries(items.map(item => [item.video.id, item.alsoFormats]))

    expect(alsoFormats).toEqual({
      tall: [],
      square: [],
      'square-2': [],
      'wide-2': [],
      draft: [],
      wide: ['1:1', '9:16'],
    })
  })

  it('counts only the variants that can already be watched', () => {
    const videos = [
      video({ id: 'tall', format: '9:16', parentVideoId: 'wide', status: 'running', previewVersion: null }),
      video({ id: 'wide', format: '16:9' }),
    ]

    const [, ready] = buildLibrary(videos, '')

    expect(ready.items[0].alsoFormats).toEqual([])
  })

  it('treats a variant whose original is not in the list as a video of its own', () => {
    const videos = [video({ id: 'tall', title: 'Invitations tall', format: '9:16', parentVideoId: 'gone' })]

    expect(buildLibrary(videos, '')[0].items).toEqual([{ video: videos[0], alsoFormats: [] }])
  })

  it('keeps the formats of the variants while the search hides them', () => {
    const videos = [
      video({ id: 'tall', title: 'Tall cut', format: '9:16', parentVideoId: 'wide' }),
      video({ id: 'wide', title: 'Invitations', format: '16:9' }),
    ]

    const [ready] = buildLibrary(videos, 'invitations')

    expect(ready.items).toEqual([{ video: videos[1], alsoFormats: ['9:16'] }])
  })
})
