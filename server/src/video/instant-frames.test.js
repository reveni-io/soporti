import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/video-versions.js', () => ({ listInstantVersions: vi.fn() }))
vi.mock('./contact-sheet.js', () => ({ captureFrame: vi.fn() }))
vi.mock('./version-html.js', () => ({ bundleVersionHtml: vi.fn() }))

const { listInstantVersions } = await import('../db/video-versions.js')
const { captureFrame } = await import('./contact-sheet.js')
const { bundleVersionHtml } = await import('./version-html.js')
const { drawInstantFrames } = await import('./instant-frames.js')

beforeEach(() => {
  vi.clearAllMocks()
  listInstantVersions.mockResolvedValue([
    { id: 41, version: 1 },
    { id: 42, version: 2 },
  ])
  bundleVersionHtml.mockResolvedValue('<html>v1</html>')
  captureFrame.mockResolvedValue(Buffer.from('png'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('drawInstantFrames', () => {
  it('draws nothing for a change without instants', async () => {
    const job = { id: 52, videoId: 'video-1' }

    expect(await drawInstantFrames(job, [], { signal: new AbortController().signal })).toEqual([])
    expect(listInstantVersions).not.toHaveBeenCalled()
  })

  it('draws each instant from the project of the version it was taken on, bundling each version once', async () => {
    const { signal } = new AbortController()
    const hook = { version: 1, second: 1.5, scene: { id: 'hook', title: 'Hook' } }
    const end = { version: 1, second: 6, scene: null }

    const frames = await drawInstantFrames({ id: 52, videoId: 'video-1' }, [hook, end], { signal })

    expect(frames).toEqual([
      { ...hook, image: `data:image/png;base64,${Buffer.from('png').toString('base64')}` },
      { ...end, image: `data:image/png;base64,${Buffer.from('png').toString('base64')}` },
    ])
    expect(listInstantVersions).toHaveBeenCalledTimes(1)
    expect(listInstantVersions).toHaveBeenCalledWith('video-1')
    expect(bundleVersionHtml).toHaveBeenCalledTimes(1)
    expect(bundleVersionHtml).toHaveBeenCalledWith({ id: 41, videoId: 'video-1' })
    expect(captureFrame).toHaveBeenCalledTimes(2)
    expect(captureFrame).toHaveBeenNthCalledWith(1, { html: '<html>v1</html>', t: 1.5, signal })
    expect(captureFrame).toHaveBeenNthCalledWith(2, { html: '<html>v1</html>', t: 6, signal })
  })

  it('goes on without the image of a frame that cannot be drawn', async () => {
    const instants = [
      { version: 1, second: 1.5, scene: { id: 'hook', title: 'Hook' } },
      { version: 1, second: 6, scene: null },
    ]

    captureFrame.mockRejectedValueOnce(new Error('Chromium crashed'))

    const frames = await drawInstantFrames({ id: 52, videoId: 'video-1' }, instants, {
      signal: new AbortController().signal,
    })

    expect(frames.map(frame => frame.image)).toEqual([null, expect.stringMatching(/^data:image\/png;base64,/)])
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(
      '[videos] Failed to draw the frame of a commented instant:',
      52,
      expect.any(Error)
    )
  })

  it('stops when the version is cancelled while a frame is drawn', async () => {
    const controller = new AbortController()
    const instants = [
      { version: 1, second: 1.5, scene: { id: 'hook', title: 'Hook' } },
      { version: 1, second: 6, scene: null },
    ]

    captureFrame.mockImplementationOnce(async () => {
      controller.abort()
      throw new Error('Target closed')
    })

    await expect(
      drawInstantFrames({ id: 52, videoId: 'video-1' }, instants, { signal: controller.signal })
    ).rejects.toThrow('Target closed')
    expect(captureFrame).toHaveBeenCalledTimes(1)
    expect(captureFrame).toHaveBeenCalledWith({ html: '<html>v1</html>', t: 1.5, signal: controller.signal })
    expect(console.error).not.toHaveBeenCalled()
  })
})
