import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../repo-pool/index.js', () => ({ hashFiles: vi.fn() }))
vi.mock('../db/video-files.js', () => ({ listProjectFiles: vi.fn(), readProjectFiles: vi.fn() }))
vi.mock('../db/video-versions.js', () => ({ listReadSources: vi.fn() }))
vi.mock('../db/video-ui-pieces.js', () => {
  return { listUiPieces: vi.fn(), readUiPieces: vi.fn(), deleteUiPieces: vi.fn(), copyUiPiecesToVersion: vi.fn() }
})

const { hashFiles } = await import('../repo-pool/index.js')
const { listProjectFiles, readProjectFiles } = await import('../db/video-files.js')
const { listReadSources } = await import('../db/video-versions.js')
const { listUiPieces, readUiPieces, deleteUiPieces, copyUiPiecesToVersion } = await import('../db/video-ui-pieces.js')
const { seedUiPieces } = await import('./seed-ui-pieces.js')
const { BYTES_PER_KB, VIDEO_SOURCE_PULL_REQUEST } = await import('../constants.js')

const REPO = 'acme/shop'
const PULL_REQUEST_NUMBER = 482
const TOKENS_FILE = 'ui/tokens.css'
const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const BUTTON = { repo: REPO, path: 'src/components/button', sha: 'b'.repeat(64) }
const TABLE = { repo: REPO, path: 'src/components/table', sha: 'c'.repeat(64) }
const THEME = { repo: REPO, path: 'src/theme/tokens', sha: 'd'.repeat(64) }
const LOGO = {
  name: 'logo.svg',
  mimeType: 'image/svg+xml',
  data: Buffer.from('<svg/>'),
  sha256: 'e'.repeat(64),
  source: { repo: REPO, path: 'public/logo.svg' },
}
const SAVED_AT = new Date('2026-12-31T05:00:00Z')
const MAX_SEEDED_PIECES = 12

let nextId = 1

function tokens(overrides = {}) {
  return piece(TOKENS_FILE, { sources: [THEME], ...overrides })
}

function piece(file, overrides = {}) {
  nextId += 1
  return {
    id: nextId,
    file,
    draws: `Draws ${file}.`,
    content: `/* ${file} */`,
    sources: [BUTTON],
    assets: [],
    updatedAt: SAVED_AT,
    ...overrides,
  }
}

function summaryOf({ content, assets, ...rest }) {
  const summaries = assets.map(({ name, sha256, source, data }) => ({ name, sha256, source, bytes: data.length }))

  return { ...rest, bytes: Buffer.byteLength(content), assets: summaries }
}

function keptAs(pieces) {
  listUiPieces.mockResolvedValue(pieces.map(summaryOf))
  readUiPieces.mockImplementation(async ids => {
    return pieces
      .filter(item => ids.includes(item.id))
      .map(({ id, content, assets, updatedAt }) => ({ id, content, assets, updatedAt }))
  })
}

function job(overrides = {}) {
  return {
    id: 41,
    videoId: VIDEO_ID,
    basedOn: null,
    video: {
      brief: { repos: [REPO], path: null },
      storyboard: { scenes: [{ sources: [{ repo: REPO, path: './src/components/table' }] }, {}] },
    },
    ...overrides,
  }
}

function repoAt(files) {
  hashFiles.mockImplementation(async (_repo, paths) => {
    return new Map(paths.filter(path => files[path]).map(path => [path, files[path]]))
  })
}

function repoAsKept() {
  repoAt({
    [BUTTON.path]: BUTTON.sha,
    [TABLE.path]: TABLE.sha,
    [THEME.path]: THEME.sha,
    [LOGO.source.path]: LOGO.sha256,
  })
}

function copied() {
  expect(copyUiPiecesToVersion).toHaveBeenCalledTimes(1)
  return copyUiPiecesToVersion.mock.calls[0][0]
}

beforeEach(() => {
  vi.clearAllMocks()
  nextId = 1
  listProjectFiles.mockResolvedValue([])
  keptAs([])
  repoAsKept()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('seedUiPieces', () => {
  it('copies the pieces of the repository and folder, their assets and manifest, and counts their files as read', async () => {
    keptAs([piece('ui/button.js', { assets: [LOGO] }), piece(TOKENS_FILE, { sources: [THEME] })])

    const { uiPieces: pieces, isSeeded } = await seedUiPieces(
      job({ video: { ...job().video, brief: { repos: [REPO], path: 'apps/web' } } })
    )

    expect(listUiPieces).toHaveBeenCalledTimes(1)
    expect(listUiPieces).toHaveBeenCalledWith({ repos: [REPO], folder: 'apps/web' })
    expect(pieces).toEqual([
      { file: TOKENS_FILE, draws: 'Draws ui/tokens.css.', changed: [] },
      { file: 'ui/button.js', draws: 'Draws ui/button.js.', changed: [] },
    ])

    const copy = copied()

    expect(copy.versionId).toBe(41)
    expect(copy.videoId).toBe(VIDEO_ID)
    expect(copy.files).toEqual({
      [TOKENS_FILE]: '/* ui/tokens.css */',
      'ui/button.js': '/* ui/button.js */',
      'ui/pieces.json': expect.any(String),
    })
    expect(JSON.parse(copy.files['ui/pieces.json'])).toEqual({
      [TOKENS_FILE]: { draws: 'Draws ui/tokens.css.', sources: [{ repo: REPO, path: THEME.path }] },
      'ui/button.js': { draws: 'Draws ui/button.js.', sources: [{ repo: REPO, path: BUTTON.path }] },
    })
    expect(copy.assets).toEqual([LOGO])
    expect(copy.readSources).toEqual([THEME, BUTTON])
    expect(isSeeded).toBe(true)
    expect(deleteUiPieces).toHaveBeenCalledTimes(1)
    expect(deleteUiPieces).toHaveBeenCalledWith([])
  })

  it('marks a piece out of date when one of its files or assets changed, and counts only the unchanged files as read', async () => {
    repoAt({
      [THEME.path]: THEME.sha,
      [BUTTON.path]: '1'.repeat(64),
      [TABLE.path]: TABLE.sha,
      [LOGO.source.path]: '2'.repeat(64),
    })
    keptAs([tokens(), piece('ui/table.js', { sources: [TABLE, BUTTON], assets: [LOGO] })])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces).toEqual([
      { file: TOKENS_FILE, draws: 'Draws ui/tokens.css.', changed: [] },
      {
        file: 'ui/table.js',
        draws: 'Draws ui/table.js.',
        changed: [
          { repo: REPO, path: BUTTON.path },
          { repo: REPO, path: LOGO.source.path },
        ],
      },
    ])
    expect(copied().readSources).toEqual([THEME, TABLE])
  })

  it('counts as read no file that is out of date for any copied piece, even one another piece holds as it is now', async () => {
    const oldTheme = { ...THEME, sha: '1'.repeat(64) }
    keptAs([piece(TOKENS_FILE, { sources: [oldTheme] }), piece('ui/button.js', { sources: [BUTTON, THEME] })])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces).toEqual([
      { file: TOKENS_FILE, draws: 'Draws ui/tokens.css.', changed: [{ repo: REPO, path: THEME.path }] },
      { file: 'ui/button.js', draws: 'Draws ui/button.js.', changed: [] },
    ])
    expect(copied().readSources).toEqual([BUTTON])
  })

  it('removes from the kept pieces one drawn from a file that is no longer in the repository', async () => {
    const gone = piece('ui/table.js', { sources: [TABLE] })
    const goneAsset = piece('ui/header.js', { assets: [LOGO] })
    repoAt({ [THEME.path]: THEME.sha, [BUTTON.path]: BUTTON.sha })
    keptAs([tokens(), gone, piece('ui/button.js'), goneAsset])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(deleteUiPieces).toHaveBeenCalledTimes(1)
    expect(deleteUiPieces).toHaveBeenCalledWith([summaryOf(gone), summaryOf(goneAsset)])
    expect(pieces.map(item => item.file)).toEqual([TOKENS_FILE, 'ui/button.js'])
  })

  it('neither uses nor removes a piece drawn from a file that is there but cannot be read', async () => {
    hashFiles.mockResolvedValue(
      new Map([
        [THEME.path, THEME.sha],
        [BUTTON.path, BUTTON.sha],
        [TABLE.path, null],
      ])
    )
    keptAs([tokens(), piece('ui/button.js'), piece('ui/table.js', { sources: [TABLE] })])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces.map(item => item.file)).toEqual([TOKENS_FILE, 'ui/button.js'])
    expect(deleteUiPieces).toHaveBeenCalledTimes(1)
    expect(deleteUiPieces).toHaveBeenCalledWith([])
  })

  it('copies no piece that names a piece left out of the copy, and nothing without the tokens', async () => {
    const table = piece('ui/table.js', { sources: [TABLE], content: "R.use('status-badge')" })
    const badge = piece('ui/status-badge.js', { sources: [{ ...BUTTON, path: 'src/components/badge' }] })
    keptAs([tokens(), table, badge, piece('ui/button.js')])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(deleteUiPieces).toHaveBeenCalledTimes(1)
    expect(deleteUiPieces).toHaveBeenCalledWith([summaryOf(badge)])
    expect(pieces.map(item => item.file)).toEqual([TOKENS_FILE, 'ui/button.js'])
    expect(Object.keys(copied().files)).toEqual([TOKENS_FILE, 'ui/button.js', 'ui/pieces.json'])

    vi.clearAllMocks()
    keptAs([piece('ui/button.js')])

    expect(await seedUiPieces(job())).toEqual({ uiPieces: [], isSeeded: false })
    expect(copyUiPiecesToVersion).not.toHaveBeenCalled()
  })

  it('neither uses nor removes the pieces of a repository it cannot read', async () => {
    hashFiles.mockRejectedValue(new Error('clone failed'))
    keptAs([piece('ui/button.js')])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces).toEqual([])
    expect(deleteUiPieces).toHaveBeenCalledTimes(1)
    expect(deleteUiPieces).toHaveBeenCalledWith([])
    expect(copyUiPiecesToVersion).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(
      '[videos] Failed to compare the UI pieces of a repository with its files:',
      REPO,
      'clone failed'
    )
  })

  it('leaves out a piece drawn partly from a repository the brief does not include', async () => {
    const other = { repo: 'acme/admin', path: 'src/button', sha: BUTTON.sha }
    keptAs([piece(TOKENS_FILE), piece('ui/button.js', { sources: [BUTTON, other] }), piece('ui/table.js')])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces.map(item => item.file)).toEqual([TOKENS_FILE, 'ui/table.js'])
    expect(hashFiles).toHaveBeenCalledTimes(1)
    expect(hashFiles).toHaveBeenCalledWith(REPO, [BUTTON.path])
  })

  it('starts with the tokens, then the pieces of the screens of the storyboard, then the newest, up to twelve', async () => {
    const newest = Array.from({ length: MAX_SEEDED_PIECES }, (_item, index) => piece(`ui/piece-${index}.js`))
    keptAs([...newest, piece('ui/table.js', { sources: [TABLE] }), piece(TOKENS_FILE)])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces.map(item => item.file)).toEqual([
      TOKENS_FILE,
      'ui/table.js',
      ...newest.slice(0, MAX_SEEDED_PIECES - 2).map(item => item.file),
    ])
  })

  it('leaves room for the video: half a megabyte of pieces and five of assets at most', async () => {
    const big = piece('ui/big.js', { content: 'x'.repeat(400 * BYTES_PER_KB) })
    const tooBig = piece('ui/too-big.js', { content: 'x'.repeat(200 * BYTES_PER_KB) })
    function font(name) {
      return { ...LOGO, name, data: Buffer.alloc(2048 * BYTES_PER_KB), source: { repo: REPO, path: name } }
    }

    repoAt({ [BUTTON.path]: BUTTON.sha, 'a.woff2': LOGO.sha256, 'b.woff2': LOGO.sha256, 'c.woff2': LOGO.sha256 })
    keptAs([
      piece(TOKENS_FILE),
      big,
      tooBig,
      piece('ui/a.js', { assets: [font('a.woff2'), font('b.woff2')] }),
      piece('ui/c.js', { assets: [font('c.woff2')] }),
      piece('ui/small.js'),
    ])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces.map(item => item.file)).toEqual([TOKENS_FILE, 'ui/big.js', 'ui/a.js', 'ui/small.js'])
  })

  it('leaves out a piece whose asset has the name of a different asset of a piece already in', async () => {
    const oldLogo = { ...LOGO, data: Buffer.from('<svg old/>'), sha256: '9'.repeat(64) }
    repoAt({ [BUTTON.path]: BUTTON.sha, [LOGO.source.path]: LOGO.sha256 })
    keptAs([
      piece(TOKENS_FILE),
      piece('ui/header.js', { assets: [LOGO] }),
      piece('ui/footer.js', { assets: [oldLogo] }),
    ])

    const { uiPieces: pieces } = await seedUiPieces(job())

    expect(pieces.map(item => item.file)).toEqual([TOKENS_FILE, 'ui/header.js'])
    expect(copied().assets).toEqual([LOGO])
  })

  it('copies one piece of each file when two repositories of the brief kept a piece with the same name', async () => {
    const adminTheme = { repo: 'acme/admin', path: 'src/theme', sha: 'f'.repeat(64) }
    repoAt({ [THEME.path]: THEME.sha, [adminTheme.path]: adminTheme.sha })
    keptAs([
      piece(TOKENS_FILE, { sources: [THEME] }),
      piece(TOKENS_FILE, { sources: [adminTheme], content: '/* admin tokens */' }),
    ])

    const { uiPieces: pieces } = await seedUiPieces(
      job({ video: { ...job().video, brief: { repos: [REPO, 'acme/admin'], path: null } } })
    )

    expect(pieces).toEqual([{ file: TOKENS_FILE, draws: 'Draws ui/tokens.css.', changed: [] }])

    const copy = copied()

    expect(copy.files[TOKENS_FILE]).toBe('/* ui/tokens.css */')
    expect(JSON.parse(copy.files['ui/pieces.json'])).toEqual({
      [TOKENS_FILE]: { draws: 'Draws ui/tokens.css.', sources: [{ repo: REPO, path: THEME.path }] },
    })
    expect(copy.readSources).toEqual([THEME])
  })

  it('copies nothing when no piece was kept for the repository', async () => {
    const result = await seedUiPieces(job())

    expect(result).toEqual({ uiPieces: [], isSeeded: false })
    expect(copyUiPiecesToVersion).not.toHaveBeenCalled()
  })

  it('reads the content and the asset bytes of the chosen pieces only', async () => {
    const kept = [
      tokens(),
      ...Array.from({ length: MAX_SEEDED_PIECES + 1 }, (_item, index) => piece(`ui/piece-${index}.js`)),
    ]
    keptAs(kept)

    const { uiPieces } = await seedUiPieces(job())

    expect(uiPieces).toHaveLength(MAX_SEEDED_PIECES)
    expect(readUiPieces).toHaveBeenCalledTimes(1)
    expect(readUiPieces).toHaveBeenCalledWith(kept.slice(0, MAX_SEEDED_PIECES).map(item => item.id))
    expect(Object.keys(copied().files)).toHaveLength(MAX_SEEDED_PIECES + 1)
  })

  it('leaves out of the copy a piece another video saved again after it was compared', async () => {
    const theme = tokens()
    const button = piece('ui/button.js')
    const table = piece('ui/table.js', { sources: [TABLE] })
    keptAs([theme, button, table])
    readUiPieces.mockResolvedValue([
      { id: theme.id, content: theme.content, assets: [], updatedAt: SAVED_AT },
      { id: button.id, content: button.content, assets: [], updatedAt: SAVED_AT },
      { id: table.id, content: '/* newer */', assets: [], updatedAt: new Date('2026-12-31T05:01:00Z') },
    ])

    const { uiPieces } = await seedUiPieces(job())

    expect(uiPieces.map(item => item.file)).toEqual([TOKENS_FILE, 'ui/button.js'])

    const copy = copied()

    expect(Object.keys(copy.files)).toEqual([TOKENS_FILE, 'ui/button.js', 'ui/pieces.json'])
    expect(copy.readSources).toEqual([THEME, BUTTON])
  })

  it('names again, without copying anything, the pieces a resumed new video holds, out of date for each of their sources it has not read', async () => {
    keptAs([piece('ui/row.js', { content: '/* saved again by another video */', sources: [THEME] })])
    readProjectFiles.mockResolvedValue({
      'ui/row.js': '/* row */',
      'ui/button.js': '/* button */',
      'ui/pieces.json': JSON.stringify({
        'ui/row.js': {
          draws: 'A row.',
          sources: [
            { repo: REPO, path: TABLE.path },
            { repo: REPO, path: BUTTON.path },
          ],
        },
        'ui/button.js': { draws: 'A button.', sources: [{ repo: REPO, path: BUTTON.path }] },
      }),
      'scenes.js': '',
    })
    listReadSources.mockResolvedValue([BUTTON])

    const result = await seedUiPieces(job({ resume: true }))

    expect(result).toEqual({
      uiPieces: [
        { file: 'ui/row.js', draws: 'A row.', changed: [{ repo: REPO, path: TABLE.path }] },
        { file: 'ui/button.js', draws: 'A button.', changed: [] },
      ],
      isSeeded: false,
    })
    expect(readProjectFiles).toHaveBeenCalledTimes(1)
    expect(readProjectFiles).toHaveBeenCalledWith(41)
    expect(listReadSources).toHaveBeenCalledTimes(1)
    expect(listReadSources).toHaveBeenCalledWith(41)
    expect(listUiPieces).not.toHaveBeenCalled()
    expect(hashFiles).not.toHaveBeenCalled()
    expect(deleteUiPieces).not.toHaveBeenCalled()
    expect(copyUiPiecesToVersion).not.toHaveBeenCalled()
  })

  it('never loads the pieces into a resumed new video, even one whose project is still empty', async () => {
    keptAs([piece('ui/button.js')])
    listReadSources.mockResolvedValue([])
    readProjectFiles.mockResolvedValue({ 'scenes.js': '' })

    expect(await seedUiPieces(job({ resume: true }))).toEqual({ uiPieces: [], isSeeded: false })

    readProjectFiles.mockResolvedValue({})

    expect(await seedUiPieces(job({ resume: true }))).toEqual({ uiPieces: [], isSeeded: false })

    expect(listUiPieces).not.toHaveBeenCalled()
    expect(copyUiPiecesToVersion).not.toHaveBeenCalled()
  })

  it('never loads the pieces into a video made from a pull request, whose branch they were not drawn from', async () => {
    keptAs([piece('ui/button.js')])

    const brief = {
      repos: [REPO],
      path: null,
      source: { kind: VIDEO_SOURCE_PULL_REQUEST, repo: REPO, number: PULL_REQUEST_NUMBER },
    }

    const seeded = await seedUiPieces(job({ video: { ...job().video, brief } }))

    expect(seeded).toEqual({ uiPieces: [], isSeeded: false })
    expect(listUiPieces).not.toHaveBeenCalled()
    expect(hashFiles).not.toHaveBeenCalled()
    expect(copyUiPiecesToVersion).not.toHaveBeenCalled()
  })

  it('never loads the pieces into an edit, a project that already has files, or a brief without repositories', async () => {
    keptAs([piece('ui/button.js')])

    const nothing = { uiPieces: [], isSeeded: false }

    expect(await seedUiPieces(job({ basedOn: 1 }))).toEqual(nothing)
    expect(await seedUiPieces(job({ video: { ...job().video, brief: { repos: [], path: null } } }))).toEqual(nothing)

    listProjectFiles.mockResolvedValue([{ path: 'scenes.js', bytes: 10 }])

    expect(await seedUiPieces(job())).toEqual(nothing)

    expect(listProjectFiles).toHaveBeenCalledTimes(1)
    expect(listProjectFiles).toHaveBeenCalledWith(41)
    expect(listUiPieces).not.toHaveBeenCalled()
    expect(copyUiPiecesToVersion).not.toHaveBeenCalled()
  })
})
