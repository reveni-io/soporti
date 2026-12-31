import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../repo-pool/index.js', () => ({ filterExistingFiles: vi.fn() }))

const { filterExistingFiles } = await import('../repo-pool/index.js')
const { mapReadSources, verifySceneSources } = await import('./sources.js')

const REPOS = ['acme/shop', 'acme/ui']

function scene(title, sources) {
  return { start: 0, end: 5, title, visual: `${title} visual`, onScreenText: '', sound: '', sources }
}

function existingFiles(filesByRepo) {
  filterExistingFiles.mockImplementation(async (repo, paths) => paths.filter(path => filesByRepo[repo]?.includes(path)))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('verifySceneSources', () => {
  it('keeps the files that exist and drops missing paths, folders and repos outside the brief', async () => {
    existingFiles({ 'acme/shop': ['app/checkout/page', 'app/checkout/page.styles'], 'acme/ui': ['button/index'] })

    const scenes = await verifySceneSources(
      [
        scene('Checkout', [
          { repo: 'acme/shop', path: 'app/checkout/page' },
          { repo: 'acme/shop', path: 'app/checkout/gone' },
          { repo: 'acme/shop', path: 'app/checkout' },
          { repo: 'other/repo', path: 'app/checkout/page' },
          { repo: 'acme/ui', path: 'button/index' },
          { repo: 'acme/shop', path: 'app/checkout/page.styles' },
        ]),
      ],
      REPOS
    )

    expect(scenes[0].sources).toEqual([
      { repo: 'acme/shop', path: 'app/checkout/page' },
      { repo: 'acme/ui', path: 'button/index' },
      { repo: 'acme/shop', path: 'app/checkout/page.styles' },
    ])
    expect(filterExistingFiles).toHaveBeenCalledTimes(2)
    expect(filterExistingFiles).toHaveBeenCalledWith('acme/shop', [
      'app/checkout/page',
      'app/checkout/gone',
      'app/checkout',
      'app/checkout/page.styles',
    ])
    expect(filterExistingFiles).toHaveBeenCalledWith('acme/ui', ['button/index'])
  })

  it('normalizes a leading slash or ./ and drops the duplicates it reveals', async () => {
    existingFiles({ 'acme/shop': ['views/orders'] })

    const scenes = await verifySceneSources(
      [
        scene('Orders', [
          { repo: 'acme/shop', path: '/views/orders' },
          { repo: 'acme/shop', path: './views/orders' },
          { repo: ' acme/shop ', path: ' views/orders ' },
          { repo: 'acme/shop', path: '/' },
        ]),
      ],
      REPOS
    )

    expect(scenes[0].sources).toEqual([{ repo: 'acme/shop', path: 'views/orders' }])
    expect(filterExistingFiles).toHaveBeenCalledTimes(1)
    expect(filterExistingFiles).toHaveBeenCalledWith('acme/shop', ['views/orders'])
  })

  it('checks each path once across scenes and leaves a scene without product empty', async () => {
    existingFiles({ 'acme/shop': ['templates/list', 'templates/detail'] })

    const scenes = await verifySceneSources(
      [
        scene('Title card', []),
        scene('List', [{ repo: 'acme/shop', path: 'templates/list' }]),
        scene('Detail', [
          { repo: 'acme/shop', path: 'templates/list' },
          { repo: 'acme/shop', path: 'templates/detail' },
        ]),
      ],
      REPOS
    )

    expect(scenes.map(item => item.sources)).toEqual([
      [],
      [{ repo: 'acme/shop', path: 'templates/list' }],
      [
        { repo: 'acme/shop', path: 'templates/list' },
        { repo: 'acme/shop', path: 'templates/detail' },
      ],
    ])
    expect(scenes[1]).toMatchObject({ title: 'List', visual: 'List visual', start: 0, end: 5 })
    expect(filterExistingFiles).toHaveBeenCalledTimes(1)
    expect(filterExistingFiles).toHaveBeenCalledWith('acme/shop', ['templates/list', 'templates/detail'])
  })

  it('keeps at most 8 files per scene, the first ones listed', async () => {
    const paths = Array.from({ length: 10 }, (_value, index) => `screens/part-${index}`)
    existingFiles({ 'acme/shop': paths })

    const scenes = await verifySceneSources(
      [
        scene(
          'Busy',
          paths.map(path => ({ repo: 'acme/shop', path }))
        ),
      ],
      REPOS
    )

    expect(scenes[0].sources.map(source => source.path)).toEqual(paths.slice(0, 8))
  })

  it('keeps the files of a repository it cannot read instead of failing', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    filterExistingFiles.mockImplementation(async (repo, paths) => {
      if (repo === 'acme/ui') throw new Error('clone failed')
      return paths.filter(path => path === 'pages/home')
    })

    const scenes = await verifySceneSources(
      [
        scene('Home', [
          { repo: 'acme/shop', path: 'pages/home' },
          { repo: 'acme/shop', path: 'pages/gone' },
          { repo: 'acme/ui', path: '/card/card' },
        ]),
      ],
      REPOS
    )

    expect(scenes[0].sources).toEqual([
      { repo: 'acme/shop', path: 'pages/home' },
      { repo: 'acme/ui', path: 'card/card' },
    ])
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError.mock.calls[0][1]).toBe('acme/ui')
    consoleError.mockRestore()
  })

  it('logs only the masked message of a failed clone, never the git error that holds the token', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const gitError = new Error('Command failed: git clone https://x-access-token:secret@github.com/acme/shop.git')
    filterExistingFiles.mockRejectedValue(new Error('Clone failed for acme/shop: ***', { cause: gitError }))

    await verifySceneSources([scene('Home', [{ repo: 'acme/shop', path: 'pages/home' }])], REPOS)

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError.mock.calls[0]).toEqual([
      '[videos] Failed to check the source files of a video in a repository:',
      'acme/shop',
      'Clone failed for acme/shop: ***',
    ])
    consoleError.mockRestore()
  })
})

describe('mapReadSources', () => {
  it('maps every file read to the hash of its last read, or null when it has none', () => {
    const reads = [
      { repo: 'acme/shop', path: 'src/button', sha: 'a' },
      { repo: 'acme/ui', path: 'src/button' },
      { repo: 'acme/shop', path: 'src/button', sha: 'b' },
    ]

    expect(mapReadSources(reads)).toEqual(
      new Map([
        ['acme/shop:src/button', 'b'],
        ['acme/ui:src/button', null],
      ])
    )
  })
})
