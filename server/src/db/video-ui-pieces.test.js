import { describe, it, expect, vi, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'

let queue = []
let calls = []
let committed = []
let transactions = 0

function tableName(ref) {
  return ref?.[Symbol.for('drizzle:Name')] ?? null
}

function makeChain(op, target, onWrite) {
  const call = { op, target: tableName(target), steps: {} }
  calls.push(call)
  onWrite(call)

  function record(name) {
    return value => {
      call.steps[name] = value
      return chain
    }
  }

  const chain = {
    where: record('where'),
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

const { videoUiPieceAssets } = await import('./schema.js')
const { saveUiPieces } = await import('./video-ui-pieces.js')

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

  it('saves the pieces in the same order whatever order they come in, so two saves never wait on each other', async () => {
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
