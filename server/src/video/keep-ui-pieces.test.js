import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/video-files.js', () => ({ loadVideoAssets: vi.fn(), readProjectFiles: vi.fn() }))
vi.mock('../db/video-versions.js', () => ({
  getVersionVoiceover: vi.fn(),
  listReadSources: vi.fn(),
  listVideoRequests: vi.fn(),
}))
vi.mock('../db/video-ui-pieces.js', () => ({ saveUiPieces: vi.fn() }))
vi.mock('../repo-pool/index.js', () => ({ hashFiles: vi.fn() }))

const { loadVideoAssets, readProjectFiles } = await import('../db/video-files.js')
const { getVersionVoiceover, listReadSources, listVideoRequests } = await import('../db/video-versions.js')
const { saveUiPieces } = await import('../db/video-ui-pieces.js')
const { hashFiles } = await import('../repo-pool/index.js')
const { collectUiPieces, keepUiPieces } = await import('./keep-ui-pieces.js')
const { VIDEO_SOURCE_PULL_REQUEST } = await import('../constants.js')

const BUTTON = { repo: 'acme/shop', path: 'src/components/button' }
const TOKENS = { repo: 'acme/shop', path: 'src/theme/tokens' }
const TABLE = { repo: 'acme/admin', path: 'src/table' }
const BUTTON_SHA = 'a'.repeat(64)
const TOKENS_SHA = 'b'.repeat(64)
const TABLE_SHA = 'c'.repeat(64)
const OTHER_SHA = 'd'.repeat(64)
const FONT = { mimeType: 'font/woff2', data: Buffer.from('wOF2'), sha256: 'f'.repeat(64) }
const FONT_SOURCE = { repo: 'acme/shop', path: 'public/fonts/sans.woff2' }
const PULL_REQUEST_NUMBER = 482
const LOGO = { mimeType: 'image/svg+xml', data: Buffer.from('<svg/>'), sha256: 'e'.repeat(64) }

const BUTTON_JS = `;(function () {
  R.UI.button = function (parent, { label, variant }) {
    const node = R.el('button', 'btn btn--' + variant, parent)
    R.setText(node, label)
    return node
  }
})()`
const TOKENS_CSS = `@font-face { font-family: Sans; src: url("assets/sans.woff2"); }
:root { --brand-color: #ff5a00; --radius-md: 8px; }`
const TABLE_JS = `;(function () {
  R.UI.table = function (parent, { columns, rows }) {
    return R.el('table', 'table', parent)
  }
})()`
const DATA_JS = `;(function () {
  R.DATA = {
    T: { intro: 0, table: 3 },
    customer: 'Lucía Gómez',
    caption: 'Refunds in two clicks',
    accent: '#ff5a00',
  }
})()`

function video(overrides = {}) {
  return {
    id: 'video-1',
    userId: 7,
    title: 'Refunds made simple',
    brief: {
      idea: 'Show how a support agent issues a refund from the order page',
      repos: ['acme/shop', 'acme/admin'],
      path: null,
      attachments: [
        { name: 'notes.pdf', text: 'Our partner Northwind Traders asked for faster refunds' },
        { name: 'shot.png', imageId: '5b0f7c3e-1d2a-4e3f-9a8b-7c6d5e4f3a2b' },
      ],
    },
    storyboard: {
      title: 'Refunds',
      scenes: [{ title: 'The order page', visual: 'The agent opens the order', sources: [BUTTON] }],
    },
    ...overrides,
  }
}

function manifest(entries) {
  return JSON.stringify(entries)
}

function project(extra = {}) {
  return {
    'project.json': '{}',
    'data.js': DATA_JS,
    'ui/button.js': BUTTON_JS,
    'ui/tokens.css': TOKENS_CSS,
    'ui/pieces.json': manifest({
      'ui/button.js': { draws: 'Primary and secondary buttons', sources: [BUTTON, TOKENS] },
      'ui/tokens.css': { draws: 'Brand colors, fonts and radii', sources: [TOKENS] },
    }),
    ...extra,
  }
}

function reads() {
  return [
    { ...BUTTON, sha: BUTTON_SHA },
    { ...TOKENS, sha: TOKENS_SHA },
    { ...TABLE, sha: TABLE_SHA },
  ]
}

function assets(extra = {}) {
  return { 'sans.woff2': { ...FONT, source: FONT_SOURCE }, ...extra }
}

function defaultBranchOf(readSources, videoAssets) {
  const assetFiles = Object.values(videoAssets).map(asset => ({ ...asset.source, sha: asset.sha256 }))
  const branch = new Map()

  for (const { repo, path, sha } of [...readSources, ...assetFiles]) {
    if (!branch.has(repo)) branch.set(repo, new Map())
    branch.get(repo).set(path, sha)
  }

  return branch
}

function collect({ files = project(), videoAssets = assets(), readSources = reads(), requests = [], ...rest } = {}) {
  const { voiceover = null, defaultBranch = defaultBranchOf(readSources, videoAssets) } = rest

  return collectUiPieces({
    video: video(rest.video),
    files,
    assets: videoAssets,
    readSources,
    requests,
    voiceover,
    defaultBranch,
  })
}

function keptFiles(result) {
  return result.kept.map(piece => piece.file)
}

function withPiece(file, content, entry) {
  const files = project({ [file]: content })
  const declared = JSON.parse(files['ui/pieces.json'])

  return { ...files, 'ui/pieces.json': manifest({ ...declared, [file]: entry }) }
}

describe('collectUiPieces', () => {
  it('keeps no piece drawn from a file that is not the same on the default branch, and keeps the others', () => {
    const defaultBranch = defaultBranchOf([{ ...BUTTON, sha: OTHER_SHA }, ...reads().slice(1)], assets())

    const result = collect({ defaultBranch })

    expect(result.total).toBe(2)
    expect(keptFiles(result)).toEqual(['ui/tokens.css'])
  })

  it('keeps no piece whose repo asset is not the same on the default branch', () => {
    const defaultBranch = defaultBranchOf(
      reads(),
      assets({ 'sans.woff2': { ...FONT, sha256: OTHER_SHA, source: FONT_SOURCE } })
    )

    expect(collect({ defaultBranch }).kept).toEqual([])
  })

  it('keeps every piece drawn from repository files read in this version, with their hashes and repo assets', () => {
    const result = collect()

    expect(result.total).toBe(2)
    expect(result.kept).toEqual([
      {
        repo: 'acme/shop',
        folder: '',
        file: 'ui/button.js',
        draws: 'Primary and secondary buttons',
        content: BUTTON_JS,
        sources: [
          { ...BUTTON, sha: BUTTON_SHA },
          { ...TOKENS, sha: TOKENS_SHA },
        ],
        assets: [],
      },
      {
        repo: 'acme/shop',
        folder: '',
        file: 'ui/tokens.css',
        draws: 'Brand colors, fonts and radii',
        content: TOKENS_CSS,
        sources: [{ ...TOKENS, sha: TOKENS_SHA }],
        assets: [{ name: 'sans.woff2', ...FONT, source: FONT_SOURCE }],
      },
    ])
  })

  it('keeps nothing from a video made from a pull request, whose branch may never be merged', () => {
    const fromPullRequest = video()

    fromPullRequest.brief.source = { kind: VIDEO_SOURCE_PULL_REQUEST, repo: BUTTON.repo, number: PULL_REQUEST_NUMBER }

    expect(collect({ video: fromPullRequest })).toEqual({ total: 2, kept: [] })
  })

  it('keeps nothing from a video that has no UI pieces', () => {
    expect(collect({ files: { 'project.json': '{}', 'scenes.js': 'R.video({})' } })).toEqual({ total: 0, kept: [] })
  })

  it('files each piece under the repository of its main source and the folder of the brief', () => {
    const files = withPiece('ui/table.js', TABLE_JS, { draws: 'The data table', sources: [TABLE, TOKENS] })
    const base = video()

    const result = collect({ files, video: { brief: { ...base.brief, path: 'apps/admin' } } })

    expect(result.kept.map(piece => [piece.file, piece.repo, piece.folder])).toEqual([
      ['ui/button.js', 'acme/shop', 'apps/admin'],
      ['ui/tokens.css', 'acme/shop', 'apps/admin'],
      ['ui/table.js', 'acme/admin', 'apps/admin'],
    ])
  })

  it('leaves out a piece declared with a source that was never read in this version, or whose read has no hash', () => {
    const readSources = [{ ...BUTTON, sha: BUTTON_SHA }, TOKENS]

    expect(keptFiles(collect({ readSources }))).toEqual([])
    expect(keptFiles(collect({ readSources: [{ ...TOKENS, sha: TOKENS_SHA }] }))).toEqual(['ui/tokens.css'])
  })

  it('leaves out a piece whose source changed between two reads, since it may follow either one', () => {
    const changed = [...reads(), { ...BUTTON, sha: 'd'.repeat(64) }]
    const readTwice = [...reads(), { ...BUTTON, sha: BUTTON_SHA }]

    expect(keptFiles(collect({ readSources: changed }))).toEqual(['ui/tokens.css'])
    expect(keptFiles(collect({ readSources: readTwice }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece that uses an image added from the brief attachments', () => {
    const files = withPiece('ui/header.js', "R.el('img', 'logo').src = R.asset('logo.svg')", {
      draws: 'The header with the logo',
      sources: [BUTTON],
    })

    const result = collect({ files, videoAssets: assets({ 'logo.svg': { ...LOGO, source: null } }) })

    expect(keptFiles(result)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece that uses an asset saved before assets kept their origin', () => {
    const files = withPiece('ui/header.js', "R.el('img', 'logo').src = R.asset('logo.svg')", {
      draws: 'The header with the logo',
      sources: [BUTTON],
    })

    const result = collect({ files, videoAssets: assets({ 'logo.svg': { ...LOGO, source: undefined } }) })

    expect(keptFiles(result)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece that uses a repo asset whose name holds text of the brief', () => {
    const files = withPiece('ui/header.js', "R.el('img', 'logo').src = R.asset('northwind-traders-logo.svg')", {
      draws: 'The header with the logo',
      sources: [BUTTON],
    })
    const logo = { ...LOGO, source: { repo: 'acme/shop', path: 'public/logo.svg' } }

    const result = collect({ files, videoAssets: assets({ 'northwind-traders-logo.svg': logo }) })

    expect(keptFiles(result)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('keeps nothing when the tokens every other piece builds on are left out', () => {
    const videoAssets = { 'sans.woff2': { ...FONT, source: undefined } }

    expect(collect({ videoAssets })).toEqual({ total: 2, kept: [] })
  })

  it('leaves out every piece that names a piece left out, however far down the chain', () => {
    const files = {
      ...project({
        'ui/status-badge.js': "R.UI.statusBadge = function (parent) { R.setText(parent, 'Lucía Gómez') }",
        'ui/table.js': 'R.UI.table = function (parent, rows) { rows.forEach(row => R.UI.statusBadge(parent, row)) }',
        'ui/order-row.js': 'R.UI.orderRow = function (parent, order) { R.UI.table(parent, [order]) }',
        'ui/header.js': 'R.UI.header = function (parent) { return R.el("header", "header", parent) }',
      }),
      'ui/pieces.json': manifest({
        ...JSON.parse(project()['ui/pieces.json']),
        'ui/status-badge.js': { draws: 'A status badge', sources: [BUTTON] },
        'ui/table.js': { draws: 'A table', sources: [TABLE] },
        'ui/order-row.js': { draws: 'An order row', sources: [TABLE] },
        'ui/header.js': { draws: 'The header', sources: [BUTTON] },
      }),
    }

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css', 'ui/header.js'])
  })

  it('counts a declared piece that is not valid, and a file of ui/ that is not declared, as left out', () => {
    const files = {
      ...project({ 'ui/table.js': TABLE_JS, 'ui/order-row.js': 'R.UI.orderRow = p => R.UI.table(p, [])' }),
      'ui/pieces.json': manifest({
        ...JSON.parse(project()['ui/pieces.json']),
        'ui/order-row.js': { draws: 'An order row', sources: [TABLE] },
      }),
    }
    const tokensWithoutSources = {
      ...project(),
      'ui/pieces.json': manifest({
        ...JSON.parse(project()['ui/pieces.json']),
        'ui/tokens.css': { draws: 'Brand colors', sources: [] },
      }),
    }

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(keptFiles(collect({ files: tokensWithoutSources }))).toEqual([])
  })

  it('counts a piece declared but never written as left out, and keeps nothing without the tokens', () => {
    const declared = {
      ...project({ 'ui/order-row.js': 'R.UI.orderRow = p => R.UI.table(p, [])' }),
      'ui/pieces.json': manifest({
        ...JSON.parse(project()['ui/pieces.json']),
        'ui/table.js': { draws: 'A table', sources: [TABLE] },
        'ui/order-row.js': { draws: 'An order row', sources: [TABLE] },
      }),
    }
    const { 'ui/tokens.css': _tokens, ...withoutTokens } = project()

    expect(keptFiles(collect({ files: declared }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(keptFiles(collect({ files: withoutTokens }))).toEqual([])
  })

  it('keeps a piece that reads the data when the manifest also names data.js, which is no piece', () => {
    const files = withPiece('ui/badge.js', 'R.UI.badge = n => R.setText(n, R.DATA.status)', {
      draws: 'A status badge',
      sources: [BUTTON],
    })
    const declared = JSON.parse(files['ui/pieces.json'])
    const withData = {
      ...files,
      'ui/pieces.json': manifest({ ...declared, 'data.js': { draws: 'Data', sources: [BUTTON] } }),
    }

    expect(keptFiles(collect({ files: withData }))).toEqual(['ui/button.js', 'ui/tokens.css', 'ui/badge.js'])
  })

  it('keeps nothing when a string of the data never closes, since its strings cannot be told apart from its code', () => {
    const files = project({ 'data.js': "R.DATA = { agent: `Lucía Gómez, team: 'Support' }" })

    expect(keptFiles(collect({ files }))).toEqual([])
    expect(keptFiles(collect())).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('keeps nothing when the tokens themselves name a piece that was left out', () => {
    const files = {
      ...project({
        'ui/tokens.css': `${TOKENS_CSS}\n:root { --brand: #ff5a00; }`,
        'ui/brand.js': "R.UI.brand = n => R.setText(n, 'Lucía Gómez')",
      }),
      'ui/pieces.json': manifest({
        ...JSON.parse(project()['ui/pieces.json']),
        'ui/brand.js': { draws: 'The brand', sources: [BUTTON] },
      }),
    }

    expect(keptFiles(collect({ files }))).toEqual([])
  })

  it('leaves out a piece holding a long unbroken run of letters and digits, which could be encoded text', () => {
    const files = withPiece('ui/badge.js', `R.UI.badge = p => p.dataset.k = '${'4e6f72746877696e64'.repeat(3)}'`, {
      draws: 'A badge',
      sources: [BUTTON],
    })

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece holding a private word with its letters joined by dashes', () => {
    const files = withPiece('ui/brand.js', "R.setText(n, 'N-o-r-t-h-w-i-n-d')", {
      draws: 'The brand',
      sources: [BUTTON],
    })

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece holding a single name the brief mentions', () => {
    const files = withPiece('ui/brand.js', "R.setText(n, 'Contoso')", { draws: 'The brand', sources: [BUTTON] })
    const brief = { ...video().brief, idea: 'Show how Contoso agents issue refunds' }

    expect(keptFiles(collect({ files, video: { brief } }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('checks a piece of two megabytes made to be slow to read in well under a second', () => {
    const content = `${'url(assets/'.repeat(100_000)}${'a'.repeat(2)}${'-'.repeat(500_000)}b`
    const files = withPiece('ui/slow.css', content, { draws: 'Slow', sources: [TOKENS] })
    const start = performance.now()

    const result = collect({ files })

    expect(performance.now() - start).toBeLessThan(1000)
    expect(keptFiles(result)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece that uses an asset the video does not have, or names one it builds at run time', () => {
    const missing = withPiece('ui/header.js', `R.asset("logo.svg")`, { draws: 'The header', sources: [BUTTON] })
    const dynamic = withPiece('ui/avatar.js', 'R.asset(props.image)', { draws: 'An avatar', sources: [BUTTON] })
    const cssDynamic = withPiece('ui/bg.css', '.bg { background: url("assets/" + name) }', {
      draws: 'A background',
      sources: [TOKENS],
    })

    expect(keptFiles(collect({ files: missing }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(keptFiles(collect({ files: dynamic }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(keptFiles(collect({ files: cssDynamic }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('keeps a piece that uses repo assets through R.asset and an unquoted CSS url', () => {
    const files = withPiece(
      'ui/header.js',
      "R.el('img', 'logo').src = R.asset(`logo.svg`)\nR.S(node, 'backgroundImage', 'url(assets/sans.woff2)')",
      { draws: 'The header', sources: [BUTTON] }
    )
    const videoAssets = assets({ 'logo.svg': { ...LOGO, source: { repo: 'acme/shop', path: 'public/logo.svg' } } })

    const header = collect({ files, videoAssets }).kept.find(piece => piece.file === 'ui/header.js')

    expect(header.assets.map(asset => asset.name)).toEqual(['logo.svg', 'sans.woff2'])
  })

  it('leaves out a piece holding a name or a caption from the data of the video', () => {
    const name = withPiece('ui/card.js', "R.setText(node, 'Lucía Gómez')", { draws: 'A card', sources: [BUTTON] })
    const caption = withPiece('ui/badge.js', 'label = "refunds in two clicks"', { draws: 'A badge', sources: [BUTTON] })
    const word = withPiece('ui/menu.js', "items.push({label:'Lucía'})", { draws: 'A menu', sources: [BUTTON] })
    const files = { ...word, 'data.js': `R.DATA = { agent: 'Lucía' }` }

    expect(keptFiles(collect({ files: name }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(keptFiles(collect({ files: caption }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('reads the data of the video from a data/ folder too', () => {
    const files = withPiece('ui/card.js', "R.setText(node, 'Northwind')", { draws: 'A card', sources: [BUTTON] })

    const result = collect({ files: { ...files, 'data/people.js': `R.DATA.people = ['Northwind']` } })

    expect(keptFiles(result)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece holding text of the brief idea, an attached document or the storyboard', () => {
    const idea = withPiece('ui/hint.js', "R.setText(n, 'Issues a refund from the order page')", {
      draws: 'A hint',
      sources: [BUTTON],
    })
    const document = withPiece('ui/footer.js', '// thanks to Northwind Traders', {
      draws: 'The footer',
      sources: [BUTTON],
    })
    const storyboard = withPiece('ui/title.js', "R.setText(n, 'The agent opens the order')", {
      draws: 'A title',
      sources: [BUTTON],
    })

    for (const files of [idea, document, storyboard]) {
      expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    }
  })

  it('leaves out a piece holding text of a change request of the video or of the video it was made from', () => {
    const files = withPiece('ui/banner.js', "R.setText(n, 'Free returns all summer')", {
      draws: 'A banner',
      sources: [BUTTON],
    })

    const result = collect({ files, requests: ['Add a banner that says: free returns all summer.'] })

    expect(keptFiles(result)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece holding a line of the voiceover the version was read with, even one the storyboard no longer says', () => {
    const files = withPiece('ui/subtitle.js', "R.setText(n, 'Every refund lands in under a minute')", {
      draws: 'A subtitle',
      sources: [BUTTON],
    })
    const voiceover = [{ sceneId: 'scene-1', text: 'Every refund lands in under a minute.', durationMs: 2400 }]

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css', 'ui/subtitle.js'])
    expect(keptFiles(collect({ files, voiceover }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece holding text of an attached document split into short strings', () => {
    const files = withPiece('ui/note.js', "R.setText(n, 'Our part' + 'ner North' + 'wind Tra' + 'ders')", {
      draws: 'A note',
      sources: [BUTTON],
    })

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('leaves out a piece holding a run of single letters or digits spaced apart, which could be spelled-out text or figures', () => {
    const spelled = withPiece('ui/name.js', "R.setText(n, 'L u c í a  G ó m e z')", {
      draws: 'A name',
      sources: [BUTTON],
    })
    const described = withPiece('ui/card.js', BUTTON_JS, { draws: 'A card for L-u-c-í-a G-ó-m-e-z', sources: [BUTTON] })
    const digits = withPiece('ui/chart.js', 'const values = [6, 1, 2, 3, 4, 5, 6, 7, 8, 9]', {
      draws: 'A chart',
      sources: [BUTTON],
    })

    for (const files of [spelled, described, digits]) {
      expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    }
  })

  it('leaves out a piece whose description or file name holds private text', () => {
    const files = withPiece('ui/card.js', BUTTON_JS, { draws: 'Card for Lucía Gómez', sources: [BUTTON] })
    const named = withPiece('ui/refunds-in-two-clicks.js', BUTTON_JS, { draws: 'A card', sources: [BUTTON] })

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(
      keptFiles(collect({ files: { ...named, 'data.js': `R.DATA = { slug: 'refunds in two clicks' }` } }))
    ).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('keeps pieces whose CSS names and colors only look like words or values of the video', () => {
    const files = withPiece('ui/status.css', '.status--refund-order-page { color: #ff5a00 }', {
      draws: 'Status colors',
      sources: [TOKENS],
    })

    expect(keptFiles(collect({ files }))).toEqual(['ui/button.js', 'ui/tokens.css', 'ui/status.css'])
  })
})

describe('keepUiPieces', () => {
  const JOB = { id: 41, videoId: 'video-1', video: video() }

  beforeEach(() => {
    vi.clearAllMocks()
    readProjectFiles.mockResolvedValue(project())
    loadVideoAssets.mockResolvedValue(assets())
    listReadSources.mockResolvedValue(reads())
    listVideoRequests.mockResolvedValue(['Make the button bigger.'])
    getVersionVoiceover.mockResolvedValue(null)
    saveUiPieces.mockResolvedValue()
    hashFiles.mockImplementation(async repo => defaultBranchOf(reads(), assets()).get(repo))
  })

  it('saves the pieces of the version that may be shared', async () => {
    readProjectFiles.mockResolvedValue(
      withPiece('ui/card.js', "R.setText(node, 'Lucía Gómez')", { draws: 'A card', sources: [BUTTON] })
    )

    await keepUiPieces(JOB)

    expect(readProjectFiles).toHaveBeenCalledTimes(1)
    expect(readProjectFiles).toHaveBeenCalledWith(41)
    expect(loadVideoAssets).toHaveBeenCalledTimes(1)
    expect(loadVideoAssets).toHaveBeenCalledWith('video-1')
    expect(listReadSources).toHaveBeenCalledTimes(1)
    expect(listReadSources).toHaveBeenCalledWith(41)
    expect(listVideoRequests).toHaveBeenCalledTimes(1)
    expect(listVideoRequests).toHaveBeenCalledWith('video-1')
    expect(getVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(getVersionVoiceover).toHaveBeenCalledWith(41)
    expect(hashFiles).toHaveBeenCalledTimes(1)
    expect(hashFiles).toHaveBeenCalledWith(BUTTON.repo, [BUTTON.path, TOKENS.path, FONT_SOURCE.path])
    expect(saveUiPieces).toHaveBeenCalledTimes(1)
    expect(saveUiPieces.mock.calls[0][0].map(piece => piece.file)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('keeps nothing read from the branch of a pull request once its link is gone from the idea', async () => {
    hashFiles.mockImplementation(async repo => {
      return defaultBranchOf(
        [{ ...BUTTON, sha: OTHER_SHA }, { ...TOKENS, sha: OTHER_SHA }, ...reads().slice(2)],
        assets()
      ).get(repo)
    })

    await keepUiPieces(JOB)

    expect(hashFiles).toHaveBeenCalledTimes(1)
    expect(saveUiPieces).not.toHaveBeenCalled()
  })

  it('compares nothing with the default branch for a video made from a pull request', async () => {
    const job = { ...JOB, video: video() }

    job.video.brief.source = { kind: VIDEO_SOURCE_PULL_REQUEST, repo: BUTTON.repo, number: PULL_REQUEST_NUMBER }

    await keepUiPieces(job)

    expect(readProjectFiles).toHaveBeenCalledTimes(1)
    expect(readProjectFiles).toHaveBeenCalledWith(41)
    expect(hashFiles).not.toHaveBeenCalled()
    expect(saveUiPieces).not.toHaveBeenCalled()
  })

  it('keeps nothing from a repo whose default branch cannot be compared', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    hashFiles.mockRejectedValue(new Error('clone failed'))

    await keepUiPieces(JOB)

    expect(saveUiPieces).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '[videos] Failed to compare the UI pieces of a repository with its files:',
      BUTTON.repo,
      'clone failed'
    )

    consoleError.mockRestore()
  })

  it('saves no piece holding a line of the voiceover of the version', async () => {
    readProjectFiles.mockResolvedValue(
      withPiece('ui/subtitle.js', "R.setText(node, 'Every refund lands in under a minute')", {
        draws: 'A subtitle',
        sources: [BUTTON],
      })
    )
    getVersionVoiceover.mockResolvedValue([{ sceneId: 'scene-1', text: 'Every refund lands in under a minute.' }])

    await keepUiPieces(JOB)

    expect(saveUiPieces).toHaveBeenCalledTimes(1)
    expect(saveUiPieces.mock.calls[0][0].map(piece => piece.file)).toEqual(['ui/button.js', 'ui/tokens.css'])
  })

  it('saves nothing and compares nothing with the default branch for a version without UI pieces', async () => {
    readProjectFiles.mockResolvedValue({ 'project.json': '{}' })

    await keepUiPieces(JOB)

    expect(hashFiles).not.toHaveBeenCalled()
    expect(saveUiPieces).not.toHaveBeenCalled()
  })
})
