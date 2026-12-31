import { describe, it, expect, vi, beforeEach } from 'vitest'
import { exampleProjectFixture } from './__fixtures__/example-project.js'

vi.mock('../agent/tools.js', () => ({ buildRepoTools: vi.fn(() => [{ name: 'get_file_contents' }]) }))
vi.mock('../repo-pool/index.js', () => {
  return { hashFiles: vi.fn(), hashFilesAt: vi.fn(), readBinaryFile: vi.fn(), readBinaryFileAt: vi.fn() }
})
vi.mock('../db/attachment-images.js', () => ({ getAttachmentImages: vi.fn() }))
vi.mock('../db/video-versions.js', () => ({ addReadSource: vi.fn() }))
vi.mock('../db/video-files.js', () => {
  return {
    deleteProjectFile: vi.fn(),
    listProjectFiles: vi.fn(),
    listVideoAssets: vi.fn(),
    loadVideoAssets: vi.fn(),
    readProjectFile: vi.fn(),
    readProjectFiles: vi.fn(),
    saveProjectFile: vi.fn(),
    saveVersionFrame: vi.fn(),
    saveVideoAsset: vi.fn(),
  }
})
vi.mock('./inspect.js', () => ({ inspectProject: vi.fn() }))
vi.mock('./version-voiceover.js', () => ({ changeVoiceoverLine: vi.fn(), loadVersionVoiceover: vi.fn() }))
vi.mock('./contact-sheet.js', () => ({ captureContactSheet: vi.fn() }))

const { buildRepoTools } = await import('../agent/tools.js')
const { hashFiles, hashFilesAt, readBinaryFile, readBinaryFileAt } = await import('../repo-pool/index.js')
const { getAttachmentImages } = await import('../db/attachment-images.js')
const { addReadSource } = await import('../db/video-versions.js')
const files = await import('../db/video-files.js')
const { inspectProject } = await import('./inspect.js')
const { changeVoiceoverLine, loadVersionVoiceover } = await import('./version-voiceover.js')
const { captureContactSheet } = await import('./contact-sheet.js')
const { buildVideoTools, describeToolStep, runVideoCheck } = await import('./tools.js')
const { VideoProjectError } = await import('./project-error.js')

const KB = 1024
const MB = 1024 * KB
const IMAGE_ID = '5b0f7c3e-1d2a-4e3f-9a8b-7c6d5e4f3a2b'
const MESSAGE_IMAGE_ID = '6c1a8d4f-2e3b-4f4a-8b9c-8d7e6f5a4b3c'
const PNG = Buffer.from('png-bytes')
const PNG_BASE64 = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(200, 1)]).toString('base64')
const WOFF2_BASE64 = Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(200, 2)]).toString('base64')
const VIEW = { repo: 'acme/web', path: 'views/checkout' }
const STYLES = { repo: 'acme/web', path: 'views/checkout.styles' }
const BUTTON = { repo: 'acme/ui', path: 'button/index' }
const VIEW_SHA = 'a'.repeat(64)
const STYLES_SHA = 'b'.repeat(64)
const BRANCH_WORKTREE = '/tmp/soporti-repos/acme--web--pr-7-abc123'

let ctx

function context() {
  return {
    job: {
      id: 41,
      videoId: 'video-1',
      video: {
        userId: 7,
        brief: {
          repos: ['acme/web'],
          pace: 'normal',
          attachments: [
            { name: 'shot.png', imageId: IMAGE_ID },
            { name: 'notes.pdf', text: 'Notes' },
          ],
        },
      },
    },
    attachmentImageIds: new Set([IMAGE_ID, MESSAGE_IMAGE_ID]),
    reporter: { event: vi.fn() },
    state: { lastCheck: { ok: true }, revision: 0, pendingSources: new Map(), readSources: new Map() },
  }
}

function findTool(name) {
  return buildVideoTools(ctx).find(item => item.name === name)
}

async function invoke(name, input) {
  return findTool(name).invoke({}, JSON.stringify(input))
}

async function invokeJson(name, input) {
  return JSON.parse(await invoke(name, input))
}

function report(overrides = {}) {
  return {
    ok: true,
    errors: [],
    warnings: [],
    meta: { width: 1920, height: 1080, fps: 30, duration: 7 },
    cues: [
      { t: 0.4, type: 'open' },
      { t: 1, type: 'key' },
      { t: 1.1, type: 'key' },
    ],
    captions: [{ text: 'Made with the kit', from: 1.5, to: 6, needed: 1.83, ok: true }],
    seekMs: 1.2,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  ctx = context()
  files.listProjectFiles.mockResolvedValue([{ path: 'scenes.js', bytes: 2 * KB }])
  files.listVideoAssets.mockResolvedValue([{ name: 'logo.svg', mimeType: 'image/svg+xml', bytes: KB }])
  files.readProjectFiles.mockResolvedValue(exampleProjectFixture.files)
  files.loadVideoAssets.mockResolvedValue(exampleProjectFixture.assets)
  loadVersionVoiceover.mockResolvedValue([])
  files.saveVersionFrame.mockResolvedValue(9)
  inspectProject.mockResolvedValue(report())
})

describe('set_voiceover_line', () => {
  const SCRIPT = [{ sceneId: 'aaaa1111', key: 'k1', text: 'Some orders repeat.', durationMs: 2340 }]

  it('is only there for a version whose voiceover has lines', () => {
    expect(findTool('set_voiceover_line')).toBeUndefined()

    ctx.job.voiceover = []
    expect(findTool('set_voiceover_line')).toBeUndefined()

    ctx.job.voiceover = SCRIPT
    expect(findTool('set_voiceover_line')).toBeDefined()
  })

  it('records the new line of a scene, returns its length and asks for a new check', async () => {
    const signal = new AbortController().signal
    const changed = { sceneId: 'aaaa1111', seconds: 2.5, sceneSeconds: 4 }

    ctx.job.voiceover = SCRIPT
    ctx.signal = signal
    changeVoiceoverLine.mockResolvedValue(changed)

    const result = await invokeJson('set_voiceover_line', { sceneId: 'aaaa1111', text: '  Most orders come back. ' })

    expect(result).toEqual(changed)
    expect(changeVoiceoverLine).toHaveBeenCalledTimes(1)
    expect(changeVoiceoverLine).toHaveBeenCalledWith(ctx.job, {
      sceneId: 'aaaa1111',
      text: 'Most orders come back.',
      signal,
    })
    expect(ctx.state.lastCheck).toBeNull()
    expect(ctx.state.revision).toBe(1)
  })

  it('hands the reason back to the model when the line cannot be changed', async () => {
    ctx.job.voiceover = SCRIPT
    changeVoiceoverLine.mockRejectedValue(new VideoProjectError('This video has no scene ffff9999.'))

    const result = await invokeJson('set_voiceover_line', { sceneId: 'ffff9999', text: 'Hello.' })

    expect(result).toEqual({ error: 'This video has no scene ffff9999.' })
    expect(ctx.state.lastCheck).toEqual({ ok: true })
  })

  it('names the step it shows in the studio', () => {
    expect(describeToolStep('set_voiceover_line', '{"sceneId":"aaaa1111","text":"Hi."}')).toBe(
      'Recording a new voiceover line'
    )
  })
})

describe('buildVideoTools', () => {
  it('adds the repo tools restricted to the repos of the brief', () => {
    const names = buildVideoTools(ctx).map(item => item.name)

    expect(buildRepoTools).toHaveBeenCalledTimes(1)
    expect(buildRepoTools).toHaveBeenCalledWith(['acme/web'], { onFileRead: expect.any(Function) })
    expect(names).toEqual([
      'get_file_contents',
      'list_project_files',
      'read_project_file',
      'write_project_file',
      'edit_project_file',
      'delete_project_file',
      'copy_repo_asset',
      'use_attachment_image',
      'check_video',
      'preview_frames',
      'report_progress',
    ])
  })
})

describe('project file tools', () => {
  it('lists the files, the assets and the limits', async () => {
    const result = await invokeJson('list_project_files', {})

    expect(files.listProjectFiles).toHaveBeenCalledWith(41)
    expect(files.listVideoAssets).toHaveBeenCalledWith('video-1')
    expect(result).toEqual({
      files: [{ path: 'scenes.js', bytes: 2 * KB }],
      assets: [{ name: 'logo.svg', mimeType: 'image/svg+xml', bytes: KB }],
      limits: { files: 40, fileBytes: 400 * KB, filesBytes: 2 * MB },
    })
  })

  it('reads a whole file, or says it does not exist', async () => {
    files.readProjectFile.mockResolvedValueOnce('R.video({})').mockResolvedValueOnce(null)

    expect(await invokeJson('read_project_file', { path: 'scenes.js' })).toEqual({
      path: 'scenes.js',
      content: 'R.video({})',
    })
    expect((await invokeJson('read_project_file', { path: 'nope.js' })).error).toContain('"nope.js" does not exist')
    expect(files.readProjectFile).toHaveBeenCalledWith(41, 'scenes.js')
  })

  it('writes a file and forgets the last check', async () => {
    const result = await invokeJson('write_project_file', { path: 'ui/table.js', content: 'const a = 1' })

    expect(result).toEqual({ path: 'ui/table.js', bytes: 11 })
    expect(files.saveProjectFile).toHaveBeenCalledTimes(1)
    expect(files.saveProjectFile).toHaveBeenCalledWith(41, 'ui/table.js', 'const a = 1')
    expect(ctx.state.lastCheck).toBeNull()
  })

  it.each([
    ['Scenes.js', 'is not a valid file path'],
    ['../scenes.js', 'is not a valid file path'],
    ['kit/core.js', 'is reserved'],
    ['assets/logo.svg', 'is reserved'],
    ['notes.md', 'unsupported extension'],
  ])('refuses to write %s', async (path, message) => {
    const result = await invokeJson('write_project_file', { path, content: 'x' })

    expect(result.error).toContain(message)
    expect(files.saveProjectFile).not.toHaveBeenCalled()
    expect(ctx.state.lastCheck).toEqual({ ok: true })
  })

  it('refuses a file over 400 KB', async () => {
    const result = await invokeJson('write_project_file', { path: 'data.js', content: 'x'.repeat(400 * KB + 1) })

    expect(result.error).toContain('a file can be at most 400 KB')
    expect(files.saveProjectFile).not.toHaveBeenCalled()
  })

  it('refuses a 41st file but lets an existing one be replaced', async () => {
    const forty = Array.from({ length: 40 }, (_, i) => ({ path: `f${i}.js`, bytes: 10 }))
    files.listProjectFiles.mockResolvedValue(forty)

    const added = await invokeJson('write_project_file', { path: 'new.js', content: 'x' })
    const replaced = await invokeJson('write_project_file', { path: 'f3.js', content: 'y' })

    expect(added.error).toBe('The project already has 40 files: delete one before adding another.')
    expect(replaced).toEqual({ path: 'f3.js', bytes: 1 })
    expect(files.saveProjectFile).toHaveBeenCalledTimes(1)
  })

  it('refuses a write that takes the project over 2 MB', async () => {
    files.listProjectFiles.mockResolvedValue(
      Array.from({ length: 6 }, (_, i) => ({ path: `f${i}.js`, bytes: 350 * KB }))
    )

    const result = await invokeJson('write_project_file', { path: 'more.js', content: 'x'.repeat(50 * KB) })

    expect(result.error).toBe('The project files would add up to 2.1 MB: the limit is 2.0 MB.')
  })

  it('edits a file by exact replacement', async () => {
    files.readProjectFile.mockResolvedValue("const T = { open: 0.4 }\nconst COLOR = 'green'")

    const result = await invokeJson('edit_project_file', {
      path: 'data.js',
      oldString: "'green'",
      newString: "'orange'",
    })

    expect(result).toEqual({ path: 'data.js', bytes: 46 })
    expect(files.saveProjectFile).toHaveBeenCalledWith(41, 'data.js', "const T = { open: 0.4 }\nconst COLOR = 'orange'")
  })

  it('refuses an ambiguous edit unless replaceAll is set', async () => {
    files.readProjectFile.mockResolvedValue('a b a')

    const refused = await invokeJson('edit_project_file', { path: 'data.js', oldString: 'a', newString: 'c' })
    const replaced = await invokeJson('edit_project_file', {
      path: 'data.js',
      oldString: 'a',
      newString: 'c',
      replaceAll: true,
    })

    expect(refused.error).toContain('appears 2 times')
    expect(replaced).toEqual({ path: 'data.js', bytes: 5 })
    expect(files.saveProjectFile).toHaveBeenCalledWith(41, 'data.js', 'c b c')
  })

  it('explains a missing file, a missing oldString and an empty oldString', async () => {
    files.readProjectFile.mockResolvedValueOnce(null).mockResolvedValue('abc')

    const missingFile = await invokeJson('edit_project_file', { path: 'x.js', oldString: 'a', newString: 'b' })
    const notFound = await invokeJson('edit_project_file', { path: 'x.js', oldString: 'zzz', newString: 'b' })
    const empty = await invokeJson('edit_project_file', { path: 'x.js', oldString: '', newString: 'b' })

    expect(missingFile.error).toContain('Create it with write_project_file')
    expect(notFound.error).toContain('oldString was not found in "x.js"')
    expect(empty.error).toBe('oldString cannot be empty.')
    expect(files.saveProjectFile).not.toHaveBeenCalled()
  })

  it('deletes a file and forgets the last check, or says it does not exist', async () => {
    files.deleteProjectFile.mockResolvedValueOnce(true).mockResolvedValueOnce(false)

    expect(await invokeJson('delete_project_file', { path: 'old.js' })).toEqual({ deleted: 'old.js' })
    expect(ctx.state.lastCheck).toBeNull()
    expect((await invokeJson('delete_project_file', { path: 'old.js' })).error).toBe('"old.js" does not exist.')
    expect(files.deleteProjectFile).toHaveBeenCalledWith(41, 'old.js')
  })
})

describe('images and fonts written as base64', () => {
  it('refuses to write a file that embeds an image, and says what to do instead', async () => {
    files.readProjectFile.mockResolvedValue(null)

    const result = await invokeJson('write_project_file', {
      path: 'data.js',
      content: `R.DATA = { logo: 'data:image/png;base64,${PNG_BASE64}' }`,
    })

    expect(result.error).toContain(
      '"data.js" would embed an image or a font as base64 ("data:image/png;base64,iVBORw0KGgo'
    )
    expect(result.error).toContain('copy the file from a repository with copy_repo_asset')
    expect(result.error).toContain('add an image attached to the brief or to a message with use_attachment_image')
    expect(result.error).toContain('write its name as text instead: never draw a logo')
    expect(result.error).toContain('When a font is in neither, use the closest system font stack.')
    expect(files.saveProjectFile).not.toHaveBeenCalled()
    expect(ctx.state.lastCheck).toEqual({ ok: true })
  })

  it('refuses an edit that adds a font', async () => {
    files.readProjectFile.mockResolvedValue("@font-face { font-family: 'Brand'; src: local('Brand'); }")

    const result = await invokeJson('edit_project_file', {
      path: 'style.css',
      oldString: "local('Brand')",
      newString: `url(data:font/woff2;base64,${WOFF2_BASE64})`,
    })

    expect(result.error).toContain('"style.css" would embed an image or a font as base64 ("data:font/woff2;base64,')
    expect(files.saveProjectFile).not.toHaveBeenCalled()
  })

  it('refuses an image kept in a variable apart from its data URI', async () => {
    files.readProjectFile.mockResolvedValue("const LOGO = ''\nlogo.src = 'data:image/png;base64,' + LOGO")

    const result = await invokeJson('edit_project_file', {
      path: 'scenes.js',
      oldString: "const LOGO = ''",
      newString: `const LOGO = '${PNG_BASE64}'`,
    })

    expect(result.error).toContain('"scenes.js" would embed an image or a font as base64 ("iVBORw0KGgo')
    expect(files.saveProjectFile).not.toHaveBeenCalled()
  })

  it('edits another part of a file that already embedded an image', async () => {
    const legacyImage = `data:image/png;base64,${PNG_BASE64.repeat(1000)}`

    files.readProjectFile.mockResolvedValue(`const LOGO = '${legacyImage}'\nconst COLOR = 'green'`)

    const result = await invokeJson('edit_project_file', {
      path: 'data.js',
      oldString: "'green'",
      newString: "'orange'",
    })

    const saved = `const LOGO = '${legacyImage}'\nconst COLOR = 'orange'`

    expect(result).toEqual({ path: 'data.js', bytes: saved.length })
    expect(files.saveProjectFile).toHaveBeenCalledTimes(1)
    expect(files.saveProjectFile).toHaveBeenCalledWith(41, 'data.js', saved)
  })

  it('refuses an edit that adds a second copy of an image the file already embedded', async () => {
    const legacyImage = `data:image/png;base64,${PNG_BASE64}`

    files.readProjectFile.mockResolvedValue(`const LOGO = '${legacyImage}'\nconst COPY = null`)

    const result = await invokeJson('edit_project_file', {
      path: 'data.js',
      oldString: 'const COPY = null',
      newString: `const COPY = '${legacyImage}'`,
    })

    expect(result.error).toContain('"data.js" would embed an image or a font as base64 ("data:image/png;base64,')
    expect(files.saveProjectFile).not.toHaveBeenCalled()
  })

  it('rewrites a whole file that keeps the image it already had', async () => {
    const legacy = `R.DATA = { logo: 'data:image/png;base64,${PNG_BASE64}', color: 'green' }`
    files.readProjectFile.mockResolvedValue(legacy)

    const result = await invokeJson('write_project_file', {
      path: 'data.js',
      content: legacy.replace('green', 'orange'),
    })

    expect(files.readProjectFile).toHaveBeenCalledTimes(1)
    expect(files.readProjectFile).toHaveBeenCalledWith(41, 'data.js')
    expect(result).toEqual({ path: 'data.js', bytes: legacy.length + 1 })
    expect(files.saveProjectFile).toHaveBeenCalledTimes(1)
    expect(files.saveProjectFile).toHaveBeenCalledWith(41, 'data.js', legacy.replace('green', 'orange'))
  })

  it('writes inline SVG for the interface and an SVG data URI without base64', async () => {
    const content = [
      'const CURSOR = \'<svg viewBox="0 0 24 24"><path d="M4 2l16 10-7 1-4 7z" fill="#111"/></svg>\'',
      'const ARROW = \'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"><path d="M5 12h14"/></svg>\'',
    ].join('\n')

    const result = await invokeJson('write_project_file', { path: 'ui/cursor.js', content })

    expect(result).toEqual({ path: 'ui/cursor.js', bytes: content.length })
    expect(files.saveProjectFile).toHaveBeenCalledTimes(1)
    expect(files.saveProjectFile).toHaveBeenCalledWith(41, 'ui/cursor.js', content)
  })
})

describe('asset tools', () => {
  it('copies a file from the branch of the pull request when the repo is read there', async () => {
    ctx.workspaceFor = repo => (repo === 'acme/web' ? BRANCH_WORKTREE : null)

    readBinaryFileAt.mockResolvedValue(Buffer.from('<svg/>'))

    const result = await invokeJson('copy_repo_asset', { repo: 'acme/web', path: 'public/logo.svg', name: 'logo.svg' })

    expect(result).toMatchObject({ name: 'logo.svg' })
    expect(readBinaryFileAt).toHaveBeenCalledTimes(1)
    expect(readBinaryFileAt).toHaveBeenCalledWith(BRANCH_WORKTREE, 'public/logo.svg', {
      maxBytes: 2 * MB,
    })
    expect(readBinaryFile).not.toHaveBeenCalled()
  })

  it('copies a font from a repo of the brief into the assets of the video', async () => {
    const font = Buffer.from('wOF2-font')
    readBinaryFile.mockResolvedValue(font)

    const result = await invokeJson('copy_repo_asset', {
      repo: 'acme/web',
      path: 'public/fonts/Inter-600.woff2',
      name: 'inter-600.woff2',
    })

    expect(readBinaryFile).toHaveBeenCalledWith('acme/web', 'public/fonts/Inter-600.woff2', { maxBytes: 2 * MB })
    expect(files.saveVideoAsset).toHaveBeenCalledTimes(1)
    expect(files.saveVideoAsset).toHaveBeenCalledWith('video-1', {
      name: 'inter-600.woff2',
      mimeType: 'font/woff2',
      data: font,
      source: { repo: 'acme/web', path: 'public/fonts/Inter-600.woff2' },
    })
    expect(result).toEqual({
      name: 'inter-600.woff2',
      mimeType: 'font/woff2',
      bytes: font.length,
      css: 'url("assets/inter-600.woff2")',
      js: "R.asset('inter-600.woff2')",
    })
    expect(ctx.state.lastCheck).toBeNull()
  })

  it('keeps the repository file an asset was copied from, without a leading slash', async () => {
    readBinaryFile.mockResolvedValue(Buffer.from('<svg/>'))

    await invokeJson('copy_repo_asset', { repo: 'acme/web', path: '/public/logo.svg', name: 'logo.svg' })

    expect(files.saveVideoAsset).toHaveBeenCalledTimes(1)
    expect(files.saveVideoAsset.mock.calls[0][1].source).toEqual({ repo: 'acme/web', path: 'public/logo.svg' })
  })

  it('refuses a repo outside the brief without reading it', async () => {
    const result = await invokeJson('copy_repo_asset', { repo: 'acme/other', path: 'logo.svg', name: 'logo.svg' })

    expect(result.error).toBe('"acme/other" is not a repository of this brief: use acme/web.')
    expect(readBinaryFile).not.toHaveBeenCalled()
  })

  it('passes on why the repo file could not be read', async () => {
    readBinaryFile.mockRejectedValue(new Error('Access to ".env" is not allowed.'))

    const result = await invokeJson('copy_repo_asset', { repo: 'acme/web', path: '.env', name: 'env.svg' })

    expect(result.error).toBe('Access to ".env" is not allowed.')
    expect(files.saveVideoAsset).not.toHaveBeenCalled()
  })

  it.each([
    ['Logo.svg', 'is not a valid asset name'],
    ['logo.exe', 'is not a font'],
  ])('refuses the asset name %s', async (name, message) => {
    readBinaryFile.mockResolvedValue(Buffer.from('x'))

    const result = await invokeJson('copy_repo_asset', { repo: 'acme/web', path: 'logo.svg', name })

    expect(result.error).toContain(message)
    expect(files.saveVideoAsset).not.toHaveBeenCalled()
  })

  it('refuses an asset that takes the video over 15 MB', async () => {
    files.listVideoAssets.mockResolvedValue(Array.from({ length: 8 }, (_, i) => ({ name: `a${i}.png`, bytes: 2 * MB })))
    readBinaryFile.mockResolvedValue(Buffer.alloc(MB))

    const result = await invokeJson('copy_repo_asset', { repo: 'acme/web', path: 'hero.png', name: 'hero.png' })

    expect(result.error).toBe('The assets would add up to 17.0 MB: the limit is 15.0 MB per video.')
    expect(files.saveVideoAsset).not.toHaveBeenCalled()
  })

  it('adds an image attached to the brief', async () => {
    getAttachmentImages.mockResolvedValue(new Map([[IMAGE_ID, `data:image/png;base64,${PNG.toString('base64')}`]]))

    const result = await invokeJson('use_attachment_image', { imageId: IMAGE_ID, name: 'screenshot.png' })

    expect(getAttachmentImages).toHaveBeenCalledWith([IMAGE_ID], 7)
    expect(files.saveVideoAsset).toHaveBeenCalledTimes(1)
    expect(files.saveVideoAsset).toHaveBeenCalledWith('video-1', {
      name: 'screenshot.png',
      mimeType: 'image/png',
      data: PNG,
      source: null,
    })
    expect(result.css).toBe('url("assets/screenshot.png")')
  })

  it('adds an image attached to a message', async () => {
    getAttachmentImages.mockResolvedValue(
      new Map([[MESSAGE_IMAGE_ID, `data:image/png;base64,${PNG.toString('base64')}`]])
    )

    const result = await invokeJson('use_attachment_image', { imageId: MESSAGE_IMAGE_ID, name: 'logo.png' })

    expect(getAttachmentImages).toHaveBeenCalledTimes(1)
    expect(getAttachmentImages).toHaveBeenCalledWith([MESSAGE_IMAGE_ID], 7)
    expect(files.saveVideoAsset).toHaveBeenCalledTimes(1)
    expect(files.saveVideoAsset).toHaveBeenCalledWith('video-1', {
      name: 'logo.png',
      mimeType: 'image/png',
      data: PNG,
      source: null,
    })
    expect(result.css).toBe('url("assets/logo.png")')
  })

  it('refuses an image that is not attached, gone or named with the wrong extension', async () => {
    getAttachmentImages
      .mockResolvedValueOnce(new Map())
      .mockResolvedValueOnce(new Map([[IMAGE_ID, `data:image/png;base64,${PNG.toString('base64')}`]]))

    const foreign = await invokeJson('use_attachment_image', {
      imageId: '00000000-0000-4000-8000-000000000000',
      name: 'x.png',
    })
    const gone = await invokeJson('use_attachment_image', { imageId: IMAGE_ID, name: 'x.png' })
    const mismatch = await invokeJson('use_attachment_image', { imageId: IMAGE_ID, name: 'x.jpg' })

    expect(foreign.error).toBe('That image is not attached to the brief or to a message.')
    expect(gone.error).toBe('That image is no longer available.')
    expect(mismatch.error).toBe('The image is image/png: give the asset name the matching extension.')
    expect(files.saveVideoAsset).not.toHaveBeenCalled()
  })
})

describe('check_video', () => {
  it("bundles the project, inspects it at the brief's pace and summarizes the cues", async () => {
    ctx.state.lastCheck = null

    const result = await invokeJson('check_video', {})

    expect(inspectProject).toHaveBeenCalledTimes(1)
    const { html, pace } = inspectProject.mock.calls[0][0]
    expect(pace).toBe('normal')
    expect(html).toContain('window.__MODE__ = "render"')
    expect(html).toContain('data:image/svg+xml;base64,')
    expect(result).toEqual({
      ok: true,
      errors: [],
      warnings: [],
      meta: { width: 1920, height: 1080, fps: 30, duration: 7 },
      cues: { total: 3, byType: { open: 1, key: 2 } },
      captions: [{ text: 'Made with the kit', from: 1.5, to: 6, needed: 1.83, ok: true }],
      seekMs: 1.2,
    })
    expect(ctx.state.lastCheck.ok).toBe(true)
    expect(html).not.toContain('window.__VOICE__ = ')
  })

  it('bundles the voiceover recorded for the version, so the check places and hears it', async () => {
    loadVersionVoiceover.mockResolvedValue([{ sceneId: 'aaaa1111', pcm: Buffer.alloc(4), durationMs: 2400 }])

    await invokeJson('check_video', {})

    expect(loadVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(loadVersionVoiceover).toHaveBeenCalledWith(41, 'video-1')
    expect(inspectProject).toHaveBeenCalledTimes(1)
    expect(inspectProject.mock.calls[0][0].html).toContain('window.__VOICE__ = {"sampleRate":24000,"clips":{"aaaa1111"')
  })

  it('reports a project that cannot be bundled without opening a browser', async () => {
    files.readProjectFiles.mockResolvedValue({ 'scenes.js': 'R.video({})' })

    const result = await runVideoCheck(ctx)

    expect(inspectProject).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
    expect(result.errors[0]).toContain('project.json is missing')
    expect(ctx.state.lastCheck).toBe(result)
  })

  it('discards its report when a write lands while the page is being inspected', async () => {
    ctx.state.lastCheck = null
    let finishInspection
    inspectProject.mockImplementation(() => new Promise(resolve => (finishInspection = resolve)))

    const checking = invoke('check_video', {})
    await vi.waitFor(() => expect(inspectProject).toHaveBeenCalledTimes(1))
    await invokeJson('write_project_file', { path: 'scenes.js', content: 'R.video({ duration: 7 })' })
    finishInspection(report())
    const result = JSON.parse(await checking)

    expect(result.ok).toBe(true)
    expect(ctx.state.revision).toBe(1)
    expect(ctx.state.lastCheck).toBeNull()
  })

  it('keeps the report of a check that nothing overlapped', async () => {
    ctx.state.lastCheck = null
    await invokeJson('write_project_file', { path: 'scenes.js', content: 'x' })

    const result = await runVideoCheck(ctx)

    expect(ctx.state.revision).toBe(1)
    expect(ctx.state.lastCheck).toBe(result)
  })

  it('lets an unexpected error through', async () => {
    inspectProject.mockRejectedValue(new Error('Chromium crashed'))

    await expect(runVideoCheck(ctx)).rejects.toThrow('Chromium crashed')
  })

  it('counts the files opened for the version an edit starts from as opened for its pieces', async () => {
    const manifest = { 'ui/button.js': { draws: 'Buttons', sources: [VIEW] } }
    ctx.state.readSources = new Map([[`${VIEW.repo}:${VIEW.path}`, VIEW_SHA]])
    files.readProjectFiles.mockResolvedValue({
      ...exampleProjectFixture.files,
      'ui/button.js': '',
      'ui/pieces.json': JSON.stringify(manifest),
    })

    const result = await invokeJson('check_video', {})

    expect(result.warnings).toEqual([])
  })

  it('warns about UI pieces that are not declared or name files never opened, without failing', async () => {
    const manifest = { 'ui/button.js': { draws: 'Buttons', sources: [VIEW, STYLES] } }
    ctx.state.readSources = new Map([[`${VIEW.repo}:${VIEW.path}`, 'sha']])
    files.readProjectFiles.mockResolvedValue({
      ...exampleProjectFixture.files,
      'ui/button.js': '',
      'ui/table.js': '',
      'ui/pieces.json': JSON.stringify(manifest),
    })
    inspectProject.mockResolvedValue(report({ warnings: ['The soundtrack is quiet.'] }))

    const result = await invokeJson('check_video', {})

    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([
      'The soundtrack is quiet.',
      '"ui/table.js" is under ui/ but ui/pieces.json does not declare it: declare what it draws and its sources, or move it out of ui/.',
      '"ui/button.js" is drawn from files that were never opened for this project (acme/web views/checkout.styles): open them with get_file_contents, or remove them from its sources.',
    ])
  })

  it('warns about UI pieces even when the project cannot be bundled', async () => {
    files.readProjectFiles.mockResolvedValue({ 'scenes.js': 'R.video({})', 'ui/button.js': '' })

    const result = await runVideoCheck(ctx)

    expect(result.ok).toBe(false)
    expect(result.warnings).toEqual([
      '"ui/button.js" is under ui/ but ui/pieces.json does not declare it: declare what it draws and its sources, or move it out of ui/.',
    ])
  })
})

describe('check_video source files', () => {
  function pending(...sources) {
    return new Map(sources.map(source => [`${source.repo}:${source.path}`, source]))
  }

  function readFile(source) {
    buildVideoTools(ctx)
    return buildRepoTools.mock.calls.at(-1)[1].onFileRead(source)
  }

  beforeEach(() => {
    addReadSource.mockResolvedValue()
    hashFiles.mockImplementation(async (_repo, [path]) => {
      const hashes = { 'views/checkout': VIEW_SHA, 'views/checkout.styles': STYLES_SHA, 'views/other': 'c'.repeat(64) }
      return new Map(hashes[path] ? [[path, hashes[path]]] : [])
    })
  })

  it('fails the check while a source file is unopened, naming every one of them by repo before the other errors', async () => {
    ctx.state.pendingSources = pending(VIEW, STYLES, BUTTON)
    inspectProject.mockResolvedValue(report({ ok: false, errors: ['update(t) threw at 2 s.'] }))

    const result = await invokeJson('check_video', {})

    expect(result.ok).toBe(false)
    expect(result.errors).toEqual([
      "These files of the storyboard's screens were never opened: acme/web (views/checkout, views/checkout.styles); acme/ui (button/index).",
      'update(t) threw at 2 s.',
    ])
    expect(result.nextStep).toBe(
      'Open every file the first error lists with get_file_contents, all in one turn, and make the screens match them.'
    )
    expect(ctx.state.lastCheck.ok).toBe(false)
  })

  it('records a successful read of a source file, with a leading slash and its hash, and lets the next check pass', async () => {
    ctx.state.pendingSources = pending(VIEW)

    await readFile({ repo: 'acme/web', path: '/views/checkout' })
    const result = await runVideoCheck(ctx)

    expect(hashFiles).toHaveBeenCalledTimes(1)
    expect(hashFiles).toHaveBeenCalledWith('acme/web', ['views/checkout'])
    expect(addReadSource).toHaveBeenCalledTimes(1)
    expect(addReadSource).toHaveBeenCalledWith(41, { ...VIEW, sha: VIEW_SHA })
    expect(ctx.state.revision).toBe(1)
    expect(result).toMatchObject({ ok: true, errors: [] })
    expect(result.nextStep).toBeUndefined()
  })

  it('hashes a source file in the branch of the pull request when the repo is read there', async () => {
    ctx.workspaceFor = repo => (repo === 'acme/web' ? BRANCH_WORKTREE : null)
    ctx.state.pendingSources = pending(VIEW)

    hashFilesAt.mockResolvedValue(new Map([['views/checkout', VIEW_SHA]]))

    await readFile({ repo: 'acme/web', path: 'views/checkout' })

    expect(hashFilesAt).toHaveBeenCalledTimes(1)
    expect(hashFilesAt).toHaveBeenCalledWith(BRANCH_WORKTREE, ['views/checkout'])
    expect(hashFiles).not.toHaveBeenCalled()
    expect(addReadSource).toHaveBeenCalledTimes(1)
    expect(addReadSource).toHaveBeenCalledWith(41, { ...VIEW, sha: VIEW_SHA })
  })

  it('checks again after a source file is read, naming only the files still unread', async () => {
    ctx.state.pendingSources = pending(VIEW, STYLES)

    await readFile(STYLES)
    expect(ctx.state.lastCheck).toBeNull()
    const result = await invokeJson('check_video', {})

    expect(inspectProject).toHaveBeenCalledTimes(1)
    expect(result.errors).toEqual([
      "These files of the storyboard's screens were never opened: acme/web (views/checkout).",
    ])
  })

  it('records the reads of other files with their hash, without changing what the check requires', async () => {
    ctx.state.pendingSources = pending(VIEW)

    await readFile({ repo: 'acme/web', path: 'views/other' })
    await readFile({ repo: 'acme/ui', path: 'views/checkout' })
    const result = await invokeJson('check_video', {})

    expect(addReadSource).toHaveBeenCalledTimes(2)
    expect(addReadSource).toHaveBeenNthCalledWith(1, 41, { repo: 'acme/web', path: 'views/other', sha: 'c'.repeat(64) })
    expect(addReadSource).toHaveBeenNthCalledWith(2, 41, { repo: 'acme/ui', path: 'views/checkout', sha: VIEW_SHA })
    expect(ctx.state.revision).toBe(0)
    expect(result.errors).toEqual([
      "These files of the storyboard's screens were never opened: acme/web (views/checkout).",
    ])
  })

  it('records a file again only when its content changed since the last read', async () => {
    ctx.state.readSources = new Map([[`${STYLES.repo}:${STYLES.path}`, 'd'.repeat(64)]])

    await readFile(VIEW)
    await readFile(VIEW)
    await readFile(STYLES)

    expect(addReadSource).toHaveBeenCalledTimes(2)
    expect(addReadSource).toHaveBeenNthCalledWith(1, 41, { ...VIEW, sha: VIEW_SHA })
    expect(addReadSource).toHaveBeenNthCalledWith(2, 41, { ...STYLES, sha: STYLES_SHA })
    expect(ctx.state.readSources).toEqual(
      new Map([
        [`${STYLES.repo}:${STYLES.path}`, STYLES_SHA],
        [`${VIEW.repo}:${VIEW.path}`, VIEW_SHA],
      ])
    )
  })

  it('records a read without its hash when the file cannot be hashed', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    ctx.state.pendingSources = pending(VIEW)
    hashFiles.mockRejectedValue(new Error('clone failed'))

    await readFile(VIEW)
    const result = await runVideoCheck(ctx)

    expect(addReadSource).toHaveBeenCalledTimes(1)
    expect(addReadSource).toHaveBeenCalledWith(41, { ...VIEW, sha: null })
    expect(result).toMatchObject({ ok: true, errors: [] })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '[videos] Failed to hash a file the video agent read:',
      'acme/web',
      'clone failed'
    )
    consoleError.mockRestore()
  })

  it('still counts a read whose record could not be saved', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    ctx.state.pendingSources = pending(VIEW)
    addReadSource.mockRejectedValue(new Error('db down'))

    await readFile(VIEW)
    const result = await invokeJson('check_video', {})

    expect(result).toMatchObject({ ok: true, errors: [] })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError.mock.calls[0][0]).toBe('[videos] Failed to record a source file the video agent read:')
    consoleError.mockRestore()
  })
})

describe('preview_frames', () => {
  it('returns the contact sheet as an image next to its times and saves it', async () => {
    captureContactSheet.mockResolvedValue({ png: PNG, errors: [] })

    const result = await invoke('preview_frames', { times: [2, 9, 15], columns: 3 })

    expect(captureContactSheet).toHaveBeenCalledWith({
      html: expect.stringContaining('<!doctype html>'),
      times: [2, 9, 15],
      columns: 3,
    })
    expect(files.saveVersionFrame).toHaveBeenCalledWith(41, { times: [2, 9, 15], image: PNG })
    expect(result).toEqual([
      { type: 'text', text: JSON.stringify({ frameId: 9, times: [2, 9, 15], errors: [] }) },
      { type: 'image', image: `data:image/png;base64,${PNG.toString('base64')}` },
    ])
  })

  it('uses four columns by default', async () => {
    captureContactSheet.mockResolvedValue({ png: PNG, errors: [] })

    await invoke('preview_frames', { times: [1] })

    expect(captureContactSheet.mock.calls[0][0].columns).toBe(4)
  })

  it('reports the errors when no frame could be drawn', async () => {
    captureContactSheet.mockResolvedValue({ png: null, errors: ['ReferenceError: x is not defined'] })

    const result = JSON.parse(await invoke('preview_frames', { times: [1] }))

    expect(result.error).toBe('No frame could be drawn. ReferenceError: x is not defined')
    expect(files.saveVersionFrame).not.toHaveBeenCalled()
  })

  it('reports a project that cannot be bundled', async () => {
    files.readProjectFiles.mockResolvedValue({})

    const result = JSON.parse(await invoke('preview_frames', { times: [1] }))

    expect(result.error).toContain('project.json is missing')
    expect(captureContactSheet).not.toHaveBeenCalled()
  })
})

describe('report_progress', () => {
  it('adds the note to the events of the version', async () => {
    const result = await invoke('report_progress', { note: 'Copied the brand fonts.' })

    expect(result).toBe('Shown to the user.')
    expect(ctx.reporter.event).toHaveBeenCalledTimes(1)
    expect(ctx.reporter.event).toHaveBeenCalledWith('Copied the brand fonts.')
  })
})

describe('describeToolStep', () => {
  it.each([
    ['write_project_file', { path: 'scenes.js' }, 'Writing scenes.js'],
    ['edit_project_file', { path: 'data.js' }, 'Editing data.js'],
    ['read_project_file', { path: 'ui.js' }, 'Reading ui.js'],
    ['delete_project_file', { path: 'old.js' }, 'Deleting old.js'],
    ['list_project_files', {}, 'Listing the project files'],
    ['check_video', {}, 'Checking the page'],
    ['preview_frames', { times: [2, 9.4, 75] }, 'Reviewing frames at 0:02, 0:09, 1:15'],
    ['copy_repo_asset', { repo: 'acme/web', name: 'logo.svg' }, 'Copying logo.svg from acme/web'],
    ['use_attachment_image', { name: 'shot.png' }, 'Adding the image shot.png'],
    ['report_progress', { note: 'Fonts copied' }, 'Fonts copied'],
    ['get_directory_contents', { repo: 'acme/web' }, 'Exploring acme/web'],
    ['get_file_contents', { repo: 'acme/web', path: 'src/App.jsx' }, 'Reading src/App.jsx in acme/web'],
    ['search_code', { repo: 'acme/web', query: '--primary' }, 'Searching acme/web for "--primary"'],
    ['find_files', { repo: 'acme/web', pattern: '*.woff2' }, 'Looking for *.woff2 in acme/web'],
    ['git_log_file', { path: 'a.js' }, 'Reading the history of a.js'],
    ['git_blame', { path: 'a.js' }, 'Reading the history of a.js'],
    ['list_merged_pull_requests', { repo: 'acme/web' }, 'Listing merged pull requests in acme/web'],
    ['get_pull_request', { repo: 'acme/web', number: 7 }, 'Reading pull request #7 in acme/web'],
    ['list_commits', { repo: 'acme/web' }, 'Listing commits in acme/web'],
    ['get_commit', { repo: 'acme/web', sha: '82bc5c4' }, 'Reading commit 82bc5c4 in acme/web'],
  ])('describes %s', (name, input, expected) => {
    expect(describeToolStep(name, JSON.stringify(input))).toBe(expected)
  })

  it('falls back to the tool name for unknown tools and unreadable arguments', () => {
    expect(describeToolStep('mystery', '{}')).toBe('Running mystery')
    expect(describeToolStep('write_project_file', '{oops')).toBe('Running write_project_file')
    expect(describeToolStep('list_project_files', undefined)).toBe('Listing the project files')
  })
})
