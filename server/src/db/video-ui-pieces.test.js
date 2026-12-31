import { describe, it, expect, vi, beforeEach } from 'vitest'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'

const DIALECT = new PgDialect()

let queue = []
let calls = []
let committed = []
let transactions = 0

function tableName(ref) {
  return ref?.[Symbol.for('drizzle:Name')] ?? null
}

function makeChain(op, target, onWrite) {
  const call = { op, target: tableName(target), fields: op === 'select' ? Object.keys(target) : null, steps: {} }
  calls.push(call)
  onWrite(call)

  function record(name) {
    return value => {
      call.steps[name] = value
      return chain
    }
  }

  const chain = {
    from: record('from'),
    where: record('where'),
    orderBy: (...order) => record('orderBy')(order),
    set: record('set'),
    values: record('values'),
    onConflictDoUpdate: record('onConflict'),
    returning: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])
      return promise.then(resolve, reject)
    },
  }

  return chain
}

function makeHandle(onWrite) {
  return {
    select: fields => makeChain('select', fields, onWrite),
    update: table => makeChain('update', table, onWrite),
    insert: table => makeChain('insert', table, onWrite),
    delete: table => makeChain('delete', table, onWrite),
  }
}

const handle = {
  ...makeHandle(call => committed.push(call)),
  transaction: async fn => {
    transactions += 1
    const staged = []
    const result = await fn(makeHandle(call => staged.push(call)))
    committed.push(...staged)
    return result
  },
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { videoUiPieceAssets, videoUiPieces } = await import('./schema.js')
const { copyUiPiecesToVersion, deleteUiPieces, listUiPieces, readUiPieces, saveUiPieces } =
  await import('./video-ui-pieces.js')

const FONT = {
  name: 'sans.woff2',
  mimeType: 'font/woff2',
  data: Buffer.from('wOF2'),
  sha256: 'f'.repeat(64),
  source: { repo: 'acme/shop', path: 'public/fonts/sans.woff2' },
}

function piece(overrides = {}) {
  return {
    repo: 'acme/shop',
    folder: '',
    file: 'ui/tokens.css',
    draws: 'Brand colors and fonts',
    content: ':root {}',
    sources: [{ repo: 'acme/shop', path: 'src/theme/tokens', sha: 'a'.repeat(64) }],
    assets: [FONT],
    ...overrides,
  }
}

function toQuery(expression) {
  const { sql, params } = DIALECT.sqlToQuery(expression)

  return { sql, params }
}

function writes(op, target) {
  return calls.filter(call => call.op === op && call.target === target)
}

beforeEach(() => {
  queue = []
  calls = []
  committed = []
  transactions = 0
})

describe('saveUiPieces', () => {
  it('upserts every piece by repo, folder and file and replaces its assets, all in one transaction', async () => {
    queue = [[{ id: 5 }], [], [], [{ id: 6 }], []]

    await saveUiPieces([piece(), piece({ folder: 'apps/admin', file: 'ui/button.js', assets: [] })])

    expect(transactions).toBe(1)
    const inserts = writes('insert', 'video_ui_pieces')
    expect(inserts.map(call => call.steps.values)).toEqual([
      {
        repo: 'acme/shop',
        folder: '',
        file: 'ui/tokens.css',
        draws: 'Brand colors and fonts',
        content: ':root {}',
        sources: piece().sources,
      },
      expect.objectContaining({ folder: 'apps/admin', file: 'ui/button.js' }),
    ])
    expect(inserts[0].steps.onConflict.set).toEqual({
      draws: 'Brand colors and fonts',
      content: ':root {}',
      sources: piece().sources,
      updatedAt: expect.any(Date),
    })
    expect(writes('delete', 'video_ui_piece_assets').map(call => call.steps.where)).toEqual([
      eq(videoUiPieceAssets.pieceId, 5),
      eq(videoUiPieceAssets.pieceId, 6),
    ])
    expect(writes('insert', 'video_ui_piece_assets').map(call => call.steps.values)).toEqual([
      [{ ...FONT, pieceId: 5 }],
    ])
  })

  it('saves the pieces sorted by repository, folder and file whatever order they come in', async () => {
    const pieces = [piece({ file: 'ui/table.js' }), piece({ repo: 'acme/admin' }), piece({ file: 'ui/button.js' })]
    queue = [[{ id: 1 }], [], [], [{ id: 2 }], [], [], [{ id: 3 }], [], []]

    await saveUiPieces(pieces)

    expect(
      writes('insert', 'video_ui_pieces').map(call => `${call.steps.values.repo} ${call.steps.values.file}`)
    ).toEqual(['acme/admin ui/tokens.css', 'acme/shop ui/button.js', 'acme/shop ui/table.js'])
  })

  it('does nothing without pieces', async () => {
    await saveUiPieces([])

    expect(transactions).toBe(0)
    expect(calls).toEqual([])
  })

  it('rolls back every write of the save when one of them fails, and lets the failure through', async () => {
    queue = [[{ id: 5 }], [], [], [{ id: 6 }], new Error('deadlock detected')]

    await expect(saveUiPieces([piece(), piece({ file: 'ui/button.js' })])).rejects.toThrow('deadlock detected')

    expect(calls).toHaveLength(5)
    expect(committed).toEqual([])
  })
})

describe('listUiPieces', () => {
  it('lists the pieces of the repositories and folder, newest first, with the size of their content and assets', async () => {
    const sources = [{ repo: 'acme/shop', path: 'src/theme/tokens', sha: 'a'.repeat(64) }]
    const updatedAt = new Date('2026-12-31T05:00:00Z')
    const font = { name: FONT.name, sha256: FONT.sha256, source: FONT.source, bytes: 4 }
    queue = [
      [
        { id: 5, file: 'ui/tokens.css', draws: 'Tokens', sources, updatedAt, bytes: 8 },
        { id: 6, file: 'ui/button.js', draws: 'Buttons', sources, updatedAt, bytes: 0 },
      ],
      [{ ...font, pieceId: 5 }],
    ]

    const pieces = await listUiPieces({ repos: ['acme/shop'], folder: 'apps/web' })

    expect(pieces).toEqual([
      { id: 5, file: 'ui/tokens.css', draws: 'Tokens', sources, updatedAt, bytes: 8, assets: [font] },
      { id: 6, file: 'ui/button.js', draws: 'Buttons', sources, updatedAt, bytes: 0, assets: [] },
    ])

    expect(calls).toHaveLength(2)

    const [query, assetQuery] = calls

    expect(query.fields).toEqual(['id', 'file', 'draws', 'sources', 'updatedAt', 'bytes'])
    expect(query.steps.where).toEqual(
      and(inArray(videoUiPieces.repo, ['acme/shop']), eq(videoUiPieces.folder, 'apps/web'))
    )
    expect(query.steps.orderBy).toEqual([desc(videoUiPieces.updatedAt), asc(videoUiPieces.id)])
    expect(assetQuery.fields).toEqual(['pieceId', 'name', 'sha256', 'source', 'bytes'])
    expect(assetQuery.steps.where).toEqual(inArray(videoUiPieceAssets.pieceId, [5, 6]))
  })

  it('does not look for assets when no piece was kept', async () => {
    queue = [[]]

    expect(await listUiPieces({ repos: ['acme/shop'], folder: '' })).toEqual([])
    expect(calls).toHaveLength(1)
  })
})

describe('readUiPieces', () => {
  it('reads the content and the asset bytes of the pieces asked for only', async () => {
    const updatedAt = new Date('2026-12-31T05:00:00Z')
    queue = [[{ id: 5, content: ':root {}', updatedAt }], [{ ...FONT, pieceId: 5 }]]

    const pieces = await readUiPieces([5])

    expect(pieces).toEqual([{ id: 5, content: ':root {}', updatedAt, assets: [FONT] }])

    expect(calls).toHaveLength(2)

    const [query, assetQuery] = calls

    expect(query.fields).toEqual(['id', 'content', 'updatedAt'])
    expect(query.steps.where).toEqual(inArray(videoUiPieces.id, [5]))
    expect(assetQuery.fields).toEqual(['pieceId', 'name', 'mimeType', 'data', 'sha256', 'source'])
    expect(assetQuery.steps.where).toEqual(inArray(videoUiPieceAssets.pieceId, [5]))
  })
})

describe('deleteUiPieces', () => {
  it('deletes each piece only while it still has the sources it was read with', async () => {
    const sources = [{ repo: 'acme/shop', path: 'src/table', sha: 'c'.repeat(64) }]

    await deleteUiPieces([
      { id: 5, sources },
      { id: 6, sources },
    ])

    const deletes = writes('delete', 'video_ui_pieces').map(call => toQuery(call.steps.where))

    expect(deletes).toEqual([
      {
        sql: '("video_ui_pieces"."id" = $1 and "video_ui_pieces"."sources" = $2::jsonb)',
        params: [5, JSON.stringify(sources)],
      },
      {
        sql: '("video_ui_pieces"."id" = $1 and "video_ui_pieces"."sources" = $2::jsonb)',
        params: [6, JSON.stringify(sources)],
      },
    ])
  })
})

describe('copyUiPiecesToVersion', () => {
  it('writes the files, the assets and the files read into the version in one transaction', async () => {
    const readSources = [{ repo: 'acme/shop', path: 'src/theme/tokens', sha: 'a'.repeat(64) }]

    await copyUiPiecesToVersion({
      versionId: 41,
      videoId: 'video-1',
      files: { 'ui/tokens.css': ':root {}', 'ui/pieces.json': '{}' },
      assets: [FONT],
      readSources,
    })

    expect(transactions).toBe(1)
    expect(writes('insert', 'video_files').map(call => call.steps.values)).toEqual([
      [
        { versionId: 41, path: 'ui/tokens.css', content: ':root {}' },
        { versionId: 41, path: 'ui/pieces.json', content: '{}' },
      ],
    ])
    expect(writes('insert', 'video_assets')).toHaveLength(1)

    const [asset] = writes('insert', 'video_assets')

    expect(asset.steps.values).toEqual({ videoId: 'video-1', ...FONT })
    expect(asset.steps.onConflict.set).toEqual({
      mimeType: FONT.mimeType,
      data: FONT.data,
      sha256: FONT.sha256,
      source: FONT.source,
    })
    expect(writes('update', 'video_versions')).toHaveLength(1)

    const [update] = writes('update', 'video_versions')

    expect(toQuery(update.steps.set.readSources)).toEqual({
      sql: '"video_versions"."read_sources" || $1::jsonb',
      params: [JSON.stringify(readSources)],
    })
    expect(toQuery(update.steps.where).params).toEqual([41])
  })
})
