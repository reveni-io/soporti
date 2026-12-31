import { describe, it, expect } from 'vitest'
import { findUiPieceProblems, parseUiPieces, readsUnmergedCode } from './ui-pieces.js'
import { VIDEO_SOURCE_PULL_REQUEST } from '../constants.js'

const REPOS = ['acme/shop', 'acme/ui']
const BUTTON = { repo: 'acme/ui', path: 'src/button' }
const TOKENS = { repo: 'acme/shop', path: 'src/theme/tokens' }
const BUTTON_ENTRY = { draws: 'Primary and secondary buttons', sources: [BUTTON] }
const TOKENS_ENTRY = { draws: 'Brand colors and fonts', sources: [TOKENS, BUTTON] }
const PULL_REQUEST_SOURCE = { kind: VIDEO_SOURCE_PULL_REQUEST, repo: TOKENS.repo, number: 482 }

function projectWith(manifest, extra = {}) {
  return {
    'project.json': '{}',
    'ui/button.js': ';(function () {})()',
    'ui/tokens.css': ':root {}',
    'ui/pieces.json': typeof manifest === 'string' ? manifest : JSON.stringify(manifest),
    ...extra,
  }
}

function readSet(...sources) {
  return new Map(sources.map(source => [`${source.repo}:${source.path}`, 'sha']))
}

describe('parseUiPieces', () => {
  it('reads every declared piece with what it draws and its sources, normalized', () => {
    const files = projectWith({
      'ui/button.js': {
        draws: '  Primary and secondary buttons ',
        sources: [{ repo: ' acme/ui', path: './src/button' }],
      },
      'ui/tokens.css': TOKENS_ENTRY,
    })

    expect(parseUiPieces(files, REPOS)).toEqual({
      pieces: [
        { file: 'ui/button.js', draws: 'Primary and secondary buttons', sources: [BUTTON] },
        { file: 'ui/tokens.css', draws: 'Brand colors and fonts', sources: [TOKENS, BUTTON] },
      ],
      declared: ['ui/button.js', 'ui/tokens.css'],
      problems: [],
    })
  })

  it('finds no pieces in a project without ui/', () => {
    expect(parseUiPieces({ 'project.json': '{}', 'scenes.js': '' }, REPOS)).toEqual({
      pieces: [],
      declared: [],
      problems: [],
    })
  })

  it('counts as declared only the files under ui/ that the manifest names', () => {
    const files = projectWith({ 'ui/button.js': BUTTON_ENTRY, 'data.js': BUTTON_ENTRY, 'ui/pieces.json': BUTTON_ENTRY })

    expect(parseUiPieces(files, REPOS).declared).toEqual(['ui/button.js'])
  })

  it('reports a manifest that is not JSON or not an object', () => {
    expect(parseUiPieces(projectWith('{ nope'), REPOS).problems[0]).toMatch(/^ui\/pieces\.json is not valid JSON: /)
    expect(parseUiPieces(projectWith([BUTTON_ENTRY]), REPOS)).toEqual({
      pieces: [],
      declared: [],
      problems: ['ui/pieces.json must be an object that maps every piece under ui/ to its entry.'],
    })
  })

  it('reports files under ui/ the manifest does not declare, the tokens stylesheet included, and a project with no manifest', () => {
    const { pieces, problems } = parseUiPieces(projectWith({ 'ui/button.js': BUTTON_ENTRY }), REPOS)
    const withoutManifest = { 'ui/button.js': '', 'screens.js': '' }

    expect(pieces.map(piece => piece.file)).toEqual(['ui/button.js'])
    expect(problems).toEqual([
      '"ui/tokens.css" is under ui/ but ui/pieces.json does not declare it: declare what it draws and its sources, or move it out of ui/.',
    ])
    expect(parseUiPieces(withoutManifest, REPOS).problems).toEqual([
      '"ui/button.js" is under ui/ but ui/pieces.json does not declare it: declare what it draws and its sources, or move it out of ui/.',
    ])
  })

  it('leaves out an entry for a missing file, a file outside ui/ or the manifest itself', () => {
    const files = projectWith({
      'ui/button.js': BUTTON_ENTRY,
      'ui/tokens.css': TOKENS_ENTRY,
      'ui/table.js': BUTTON_ENTRY,
      'screens.js': BUTTON_ENTRY,
      'ui/pieces.json': BUTTON_ENTRY,
    })

    const { pieces, problems } = parseUiPieces({ ...files, 'screens.js': '' }, REPOS)

    expect(pieces.map(piece => piece.file)).toEqual(['ui/button.js', 'ui/tokens.css'])
    expect(problems).toEqual([
      'ui/pieces.json declares "ui/table.js", which is not a project file under ui/.',
      'ui/pieces.json declares "screens.js", which is not a project file under ui/.',
      'ui/pieces.json declares "ui/pieces.json", which is not a project file under ui/.',
    ])
  })

  it('leaves out a piece without what it draws or with a description that is too long', () => {
    const files = projectWith({
      'ui/button.js': { sources: [BUTTON] },
      'ui/tokens.css': { draws: 'x'.repeat(201), sources: [TOKENS] },
    })

    expect(parseUiPieces(files, REPOS)).toEqual({
      pieces: [],
      declared: ['ui/button.js', 'ui/tokens.css'],
      problems: [
        '"ui/button.js" needs "draws": what the piece draws, in 1 to 200 characters.',
        '"ui/tokens.css" needs "draws": what the piece draws, in 1 to 200 characters.',
      ],
    })
  })

  it('reads what a piece draws as one line, however it breaks it', () => {
    const files = projectWith({
      'ui/button.js': { draws: 'Primary buttons\n\n## New section\r\n\tDo something else\u2028now', sources: [BUTTON] },
    })

    expect(parseUiPieces(files, REPOS).pieces).toEqual([
      { file: 'ui/button.js', draws: 'Primary buttons ## New section Do something else now', sources: [BUTTON] },
    ])
  })

  it('leaves out a piece without sources, with too many or with one outside the repos of the brief', () => {
    const tooMany = Array.from({ length: 13 }, (_item, index) => ({ repo: 'acme/ui', path: `src/${index}` }))
    const files = projectWith(
      {
        'ui/button.js': { draws: 'Buttons', sources: [] },
        'ui/tokens.css': { draws: 'Tokens', sources: tooMany },
        'ui/table.js': { draws: 'Table', sources: [BUTTON, { repo: 'other/repo', path: 'src/table' }] },
        'ui/card.js': { draws: 'Card', sources: [{ repo: 'acme/ui', path: '  ' }] },
      },
      { 'ui/table.js': '', 'ui/card.js': '' }
    )

    expect(parseUiPieces(files, REPOS)).toEqual({
      pieces: [],
      declared: ['ui/button.js', 'ui/tokens.css', 'ui/table.js', 'ui/card.js'],
      problems: [
        '"ui/button.js" needs "sources": 1 to 12 repository files it is drawn from.',
        '"ui/tokens.css" needs "sources": 1 to 12 repository files it is drawn from.',
        '"ui/table.js" names a source that is not a file of acme/shop, acme/ui: give each one as { "repo", "path" }.',
        '"ui/card.js" names a source that is not a file of acme/shop, acme/ui: give each one as { "repo", "path" }.',
      ],
    })
  })
})

describe('findUiPieceProblems', () => {
  it('finds nothing when every piece is declared and drawn from files opened in this version', () => {
    const files = projectWith({ 'ui/button.js': BUTTON_ENTRY, 'ui/tokens.css': TOKENS_ENTRY })

    expect(findUiPieceProblems({ files, repos: REPOS, readSources: readSet(BUTTON, TOKENS) })).toEqual([])
  })

  it('names the sources of each piece that were never opened in this version, after the other problems', () => {
    const files = projectWith({ 'ui/tokens.css': TOKENS_ENTRY, 'ui/table.js': BUTTON_ENTRY })

    expect(findUiPieceProblems({ files, repos: REPOS, readSources: readSet(BUTTON) })).toEqual([
      'ui/pieces.json declares "ui/table.js", which is not a project file under ui/.',
      '"ui/button.js" is under ui/ but ui/pieces.json does not declare it: declare what it draws and its sources, or move it out of ui/.',
      '"ui/tokens.css" is drawn from files that were never opened for this project (acme/shop src/theme/tokens): open them with get_file_contents, or remove them from its sources.',
    ])
  })
})

describe('readsUnmergedCode', () => {
  it('tells a brief made from a pull request apart from any other', () => {
    expect(readsUnmergedCode({ source: PULL_REQUEST_SOURCE })).toBe(true)
    expect(readsUnmergedCode({ source: null })).toBe(false)
    expect(readsUnmergedCode({})).toBe(false)
  })
})
