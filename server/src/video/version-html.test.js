import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/video-versions.js', () => ({ getVersionVoiceover: vi.fn() }))
vi.mock('../db/video-files.js', () => ({ loadVideoAssets: vi.fn(), readProjectFiles: vi.fn() }))
vi.mock('./bundle.js', () => ({ bundleProject: vi.fn() }))
vi.mock('./kit.js', () => ({ loadKit: vi.fn() }))
vi.mock('./version-voiceover.js', () => ({ loadVersionVoiceover: vi.fn() }))

const { getVersionVoiceover } = await import('../db/video-versions.js')
const { loadVideoAssets, readProjectFiles } = await import('../db/video-files.js')
const { bundleProject } = await import('./bundle.js')
const { loadKit } = await import('./kit.js')
const { loadVersionVoiceover } = await import('./version-voiceover.js')
const { bundleVersionHtml } = await import('./version-html.js')

describe('bundleVersionHtml', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('bundles the files of a version with the assets of its video, its voiceover and the kit, to render', async () => {
    const files = [{ path: 'index.html', content: '<div></div>' }]
    const assets = [{ name: 'logo.png' }]
    const kit = { scripts: [], runtime: '' }
    const voiceover = [{ sceneId: 'hook', pcm: Buffer.from([1, 2]) }]

    readProjectFiles.mockResolvedValue(files)
    loadVideoAssets.mockResolvedValue(assets)
    loadVersionVoiceover.mockResolvedValue(voiceover)
    loadKit.mockReturnValue(kit)
    bundleProject.mockReturnValue({ html: '<html></html>' })

    expect(await bundleVersionHtml({ id: 41, videoId: 'video-1' })).toBe('<html></html>')
    expect(readProjectFiles).toHaveBeenCalledTimes(1)
    expect(readProjectFiles).toHaveBeenCalledWith(41)
    expect(loadVideoAssets).toHaveBeenCalledTimes(1)
    expect(loadVideoAssets).toHaveBeenCalledWith('video-1')
    expect(loadVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(loadVersionVoiceover).toHaveBeenCalledWith(41, 'video-1')
    expect(getVersionVoiceover).not.toHaveBeenCalled()
    expect(bundleProject).toHaveBeenCalledTimes(1)
    expect(bundleProject).toHaveBeenCalledWith({ files, assets, kit, mode: 'render', voiceover, subtitles: [] })
  })

  it('burns in the subtitles of its voiceover when asked for them', async () => {
    readProjectFiles.mockResolvedValue([])
    loadVideoAssets.mockResolvedValue([])
    loadVersionVoiceover.mockResolvedValue([])
    getVersionVoiceover.mockResolvedValue([
      { sceneId: 'hook', text: 'Set it up once.', from: 1.25, to: 2.5 },
      { sceneId: 'send', text: 'Never placed.' },
    ])
    bundleProject.mockReturnValue({ html: '<html></html>' })

    expect(await bundleVersionHtml({ id: 41, videoId: 'video-1', subtitles: true })).toBe('<html></html>')
    expect(getVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(getVersionVoiceover).toHaveBeenCalledWith(41)
    expect(bundleProject).toHaveBeenCalledTimes(1)
    expect(bundleProject).toHaveBeenCalledWith(
      expect.objectContaining({ subtitles: [{ text: 'Set it up once.', start: 1.25, end: 2.5 }] })
    )
  })
})
