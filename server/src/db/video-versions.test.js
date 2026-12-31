import { describe, it, expect, vi, beforeEach } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
let calls = []

function tableName(ref) {
  return ref?.[Symbol.for('drizzle:Name')] ?? null
}

function makeChain(op, target) {
  const call = { op, target: tableName(target), steps: {} }
  calls.push(call)
  const record = name => value => {
    call.steps[name] = value
    return chain
  }
  const chain = {
    from: table => {
      call.target = tableName(table)
      return chain
    },
    where: record('where'),
    set: record('set'),
    values: record('values'),
    for: record('for'),
    orderBy: () => chain,
    limit: () => chain,
    innerJoin: () => chain,
    leftJoin: (table, condition) => record('leftJoin')(condition),
    returning: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])
      return promise.then(resolve, reject)
    },
  }
  return chain
}

const handle = {
  execute: query => {
    calls.push({ op: 'execute', query })

    return Promise.resolve(queue.shift() ?? { rows: [] })
  },
  select: fields => {
    const chain = makeChain('select')
    calls.at(-1).fields = fields
    return chain
  },
  insert: table => makeChain('insert', table),
  update: table => makeChain('update', table),
  delete: table => makeChain('delete', table),
  transaction: fn => fn(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { videoVersions } = await import('./schema.js')
const db = await import('./video-versions.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const dialect = new PgDialect()
const BRIEF = { idea: 'Refunds in one click', pace: 'fast' }
const STORYBOARD = { title: 'Refunds', scenes: [{ id: 'hook', start: 0, end: 7, title: 'Hook' }] }
const JOB = { id: 41, videoId: VIDEO_ID, version: 2, video: { brief: BRIEF, storyboard: STORYBOARD } }

function writes(op, target) {
  return calls.filter(call => call.op === op && call.target === target)
}

beforeEach(() => {
  queue = []
  calls = []
})

describe('startProduction', () => {
  const storyboard = { title: 'Refunds', scenes: [{ title: 'Hook' }] }
  const approved = { id: VIDEO_ID, stage: 'storyboard', brief: { voiceover: true }, storyboard, pendingRequest: null }

  it('moves an approved storyboard that passes the check into production and queues version 1', async () => {
    queue = [[approved], [], []]
    const check = vi.fn().mockResolvedValue(null)

    expect(await db.startProduction(VIDEO_ID, 7, check)).toEqual({ status: 'ok' })
    expect(check).toHaveBeenCalledTimes(1)
    expect(check).toHaveBeenCalledWith({
      ...approved,
      storyboard: { ...storyboard, scenes: [{ title: 'Hook', id: 'scene-1' }] },
    })
    expect(calls[0].steps.for).toBe('update')
    expect(writes('update', 'videos')[0].steps.set).toMatchObject({ stage: 'production', pendingRequest: null })
    expect(writes('insert', 'video_versions')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      version: 1,
      kind: 'compose',
      status: 'queued',
      request: null,
    })
  })

  it('queues the version after the last one for a video whose storyboard was drafted again in production', async () => {
    queue = [[approved], [{ id: 12, version: 3, status: 'ready', previewReady: true }], [], []]

    expect(await db.startProduction(VIDEO_ID, 7, vi.fn().mockResolvedValue(null))).toEqual({ status: 'ok' })
    expect(writes('insert', 'video_versions')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      version: 4,
      kind: 'compose',
      status: 'queued',
      request: null,
    })
  })

  it('gives the version the changes kept for it before the storyboard was drafted again, and clears them', async () => {
    const kept = { ...approved, pendingRequest: 'Make the title orange.' }
    queue = [[kept], [{ id: 12, version: 3, status: 'failed', previewReady: false }], [], []]

    expect(await db.startProduction(VIDEO_ID, 7, vi.fn().mockResolvedValue(null))).toEqual({ status: 'ok' })

    const updates = writes('update', 'videos')
    const inserts = writes('insert', 'video_versions')

    expect(updates).toHaveLength(1)
    expect(updates[0].steps.set).toMatchObject({ stage: 'production', pendingRequest: null })
    expect(inserts).toHaveLength(1)
    expect(inserts[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      version: 4,
      kind: 'compose',
      status: 'queued',
      request: 'Make the title orange.',
    })
  })

  it('starts nothing when the check of the locked storyboard fails, and says why', async () => {
    queue = [[approved]]

    const result = await db.startProduction(VIDEO_ID, 7, async () => 'Too long.')

    expect(result).toEqual({ status: 'invalid', error: 'Too long.' })
    expect(writes('update', 'videos')).toHaveLength(0)
    expect(writes('insert', 'video_versions')).toHaveLength(0)
  })

  it('does nothing when the video is not in the storyboard stage with a storyboard', async () => {
    const check = vi.fn()
    queue = [[{ ...approved, stage: 'drafting' }], [{ ...approved, storyboard: null }]]

    expect(await db.startProduction(VIDEO_ID, 7, check)).toEqual({ status: 'conflict' })
    expect(await db.startProduction(VIDEO_ID, 7, check)).toEqual({ status: 'conflict' })
    expect(check).not.toHaveBeenCalled()
    expect(writes('insert', 'video_versions')).toHaveLength(0)
  })

  it('reports a video that is missing or not owned', async () => {
    queue = [[]]

    expect(await db.startProduction(VIDEO_ID, 7, vi.fn())).toEqual({ status: 'not_found' })
  })
})

describe('createChangeRequest', () => {
  it('reports a video that is missing or not owned', async () => {
    queue = [[]]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Orange.', attachments: [] })).toEqual({
      status: 'not_found',
    })
  })

  it('reports a video that is not in production', async () => {
    queue = [[{ id: VIDEO_ID, stage: 'storyboard' }]]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Orange.', attachments: [] })).toEqual({
      status: 'conflict',
    })
  })

  it.each([
    ['queued', { status: 'queued', previewReady: false }],
    ['composing', { status: 'running', previewReady: false }],
  ])('keeps a change sent while the latest version is %s for the next version', async (_label, latest) => {
    queue = [[{ id: VIDEO_ID, stage: 'production', pendingRequest: null }], [{ id: 5, version: 3, ...latest }]]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Orange.', attachments: [] })).toEqual({
      status: 'pending',
    })
    expect(writes('insert', 'video_versions')).toHaveLength(0)
    expect(writes('update', 'videos')[0].steps.set).toEqual({ pendingRequest: 'Orange.' })
    expect(writes('insert', 'video_messages')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      role: 'user',
      content: 'Orange.',
      attachments: [],
      version: 4,
    })
  })

  it('keeps a message with no words for the next version, with a request that starts it', async () => {
    const attachments = [{ name: 'logo.png', imageId: 'img-1' }]
    queue = [
      [{ id: VIDEO_ID, stage: 'production', pendingRequest: null }],
      [{ id: 5, version: 3, status: 'running', previewReady: false }],
    ]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: '', attachments })).toEqual({ status: 'pending' })
    expect(writes('update', 'videos')).toHaveLength(2)
    expect(writes('update', 'videos')[0].steps.set).toEqual({
      pendingRequest: 'Use the instants and files of this change, below.',
    })
    expect(writes('insert', 'video_messages')).toHaveLength(1)
    expect(writes('insert', 'video_messages')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      role: 'user',
      content: '',
      attachments,
      version: 4,
    })
  })

  it('keeps the request of a message that only carries files once, however many such messages are kept', async () => {
    queue = [
      [
        {
          id: VIDEO_ID,
          stage: 'production',
          pendingRequest: 'Orange.\n\nUse the instants and files of this change, below.',
        },
      ],
      [{ id: 5, version: 3, status: 'running', previewReady: false }],
    ]

    expect(
      await db.createChangeRequest(VIDEO_ID, 7, { content: '', attachments: [{ name: 'logo.png', imageId: 'img-1' }] })
    ).toEqual({ status: 'pending' })
    expect(writes('update', 'videos')).toHaveLength(2)
    expect(writes('update', 'videos')[0].steps.set).toEqual({
      pendingRequest: 'Orange.\n\nUse the instants and files of this change, below.',
    })
  })

  it('refuses a change that would make the kept changes longer than one message may be', async () => {
    queue = [[{ id: VIDEO_ID, stage: 'production', pendingRequest: 'a'.repeat(3990) }]]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Make it shorter.', attachments: [] })).toEqual({
      status: 'too_long',
    })
    expect(calls.filter(call => call.op !== 'select')).toEqual([])
  })

  it('refuses instants that would give the next version more than it reads, inserting nothing', async () => {
    const instants = [
      { version: 3, second: 2, scene: null },
      { version: 3, second: 5, scene: null },
    ]

    queue = [
      [{ id: VIDEO_ID, stage: 'production', pendingRequest: 'Orange.' }],
      [{ id: 5, version: 3, status: 'running', previewReady: false }],
      [{ total: 9 }],
    ]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: '', attachments: [], instants })).toEqual({
      status: 'too_many_instants',
    })
    expect(calls.filter(call => call.op !== 'select')).toEqual([])

    const { sql, params } = dialect.sqlToQuery(calls[2].steps.where)

    expect(sql).toBe('("video_messages"."video_id" = $1 and "video_messages"."version" = $2)')
    expect(params).toEqual([VIDEO_ID, 4])
  })

  it('keeps instants for the next version while it still reads fewer than the most it takes', async () => {
    const instants = [{ version: 3, second: 2, scene: null }]

    queue = [
      [{ id: VIDEO_ID, stage: 'production', pendingRequest: 'Orange.' }],
      [{ id: 5, version: 3, status: 'running', previewReady: false }],
      [{ total: 9 }],
    ]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: '', attachments: [], instants })).toEqual({
      status: 'pending',
    })
    expect(writes('insert', 'video_messages')).toHaveLength(1)
    expect(writes('insert', 'video_messages')[0].steps.values).toMatchObject({ instants, version: 4 })
  })

  it('adds a change to the ones already kept for the next version', async () => {
    queue = [
      [{ id: VIDEO_ID, stage: 'production', pendingRequest: 'Orange.' }],
      [{ id: 5, version: 3, status: 'running', previewReady: false }],
    ]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Shorter.', attachments: [] })).toEqual({
      status: 'pending',
    })
    expect(writes('update', 'videos')[0].steps.set).toEqual({ pendingRequest: 'Orange.\n\nShorter.' })
  })

  it('keeps a written change sent twice twice, as the user wrote it', async () => {
    queue = [
      [{ id: VIDEO_ID, stage: 'production', pendingRequest: 'Shorter.' }],
      [{ id: 5, version: 3, status: 'running', previewReady: false }],
    ]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Shorter.', attachments: [] })).toEqual({
      status: 'pending',
    })
    expect(writes('update', 'videos')).toHaveLength(2)
    expect(writes('update', 'videos')[0].steps.set).toEqual({ pendingRequest: 'Shorter.\n\nShorter.' })
  })

  it('starts the next version with the kept changes before the new one and clears them', async () => {
    queue = [
      [{ id: VIDEO_ID, stage: 'production', pendingRequest: 'Orange.' }],
      [{ id: 5, version: 3, status: 'cancelled', previewReady: false }],
    ]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Shorter.', attachments: [] })).toEqual({
      status: 'ok',
      version: 4,
    })
    expect(writes('insert', 'video_versions')[0].steps.values.request).toBe('Orange.\n\nShorter.')
    expect(writes('update', 'videos')[0].steps.set).toEqual({ pendingRequest: null })
    expect(writes('insert', 'video_messages')[0].steps.values).toMatchObject({ content: 'Shorter.', version: 4 })
  })

  it('queues a change while the latest version exports its MP4, and leaves that export alone', async () => {
    queue = [
      [{ id: VIDEO_ID, stage: 'production' }],
      [{ id: 5, version: 3, status: 'ready', previewReady: true, exportStatus: 'running' }],
    ]

    expect(await db.createChangeRequest(VIDEO_ID, 7, { content: 'Make it orange.', attachments: [] })).toEqual({
      status: 'ok',
      version: 4,
    })
    expect(writes('update', 'video_versions')).toHaveLength(0)
    expect(writes('insert', 'video_versions')).toHaveLength(1)
    expect(writes('insert', 'video_versions')[0].steps.values).toMatchObject({ version: 4, basedOn: 3 })
  })

  it('queues the next version on the newest preview, skipping a failed latest one', async () => {
    queue = [
      [{ id: VIDEO_ID, stage: 'production' }],
      [
        { id: 5, version: 3, status: 'failed', previewReady: false, basedOn: 2 },
        { id: 4, version: 2, status: 'ready', previewReady: true, basedOn: 1 },
        { id: 3, version: 1, status: 'ready', previewReady: true, basedOn: null },
      ],
    ]

    const result = await db.createChangeRequest(VIDEO_ID, 7, { content: 'Make it orange.', attachments: [] })

    expect(result).toEqual({ status: 'ok', version: 4 })
    expect(writes('update', 'video_versions')).toHaveLength(0)
    expect(writes('insert', 'video_versions')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      version: 4,
      kind: 'compose',
      status: 'queued',
      request: 'Make it orange.',
      basedOn: 2,
    })
    expect(writes('insert', 'video_messages')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      role: 'user',
      content: 'Make it orange.',
      attachments: [],
      version: 4,
    })
  })

  it('starts from scratch when the only previews were made from the storyboard before it was drafted again', async () => {
    queue = [
      [{ id: VIDEO_ID, stage: 'production' }],
      [
        { id: 6, version: 3, status: 'failed', previewReady: false, basedOn: null },
        { id: 5, version: 2, status: 'ready', previewReady: true, basedOn: 1 },
        { id: 4, version: 1, status: 'ready', previewReady: true, basedOn: null },
      ],
    ]

    const result = await db.createChangeRequest(VIDEO_ID, 7, { content: 'Make it orange.', attachments: [] })

    expect(result).toEqual({ status: 'ok', version: 4 })
    expect(writes('insert', 'video_versions')).toHaveLength(1)
    expect(writes('insert', 'video_versions')[0].steps.values.basedOn).toBeNull()
  })

  it('queues a version for a message with no words, asking to use its instants and files', async () => {
    const attachments = [{ name: 'logo.png', imageId: 'img-1' }]
    queue = [
      [{ id: VIDEO_ID, stage: 'production' }],
      [{ id: 5, version: 1, status: 'ready', previewReady: true, basedOn: null }],
    ]

    const result = await db.createChangeRequest(VIDEO_ID, 7, { content: '', attachments })

    expect(result).toEqual({ status: 'ok', version: 2 })
    expect(writes('insert', 'video_versions')).toHaveLength(1)
    expect(writes('insert', 'video_versions')[0].steps.values).toMatchObject({
      version: 2,
      request: 'Use the instants and files of this change, below.',
      basedOn: 1,
    })
    expect(writes('insert', 'video_messages')).toHaveLength(1)
    expect(writes('insert', 'video_messages')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      role: 'user',
      content: '',
      attachments,
      version: 2,
    })
  })

  it('starts from scratch when no version has a preview', async () => {
    queue = [
      [{ id: VIDEO_ID, stage: 'production' }],
      [{ id: 5, version: 1, status: 'failed', previewReady: false, basedOn: null }],
    ]

    const result = await db.createChangeRequest(VIDEO_ID, 7, { content: 'Try again in blue.', attachments: [] })

    expect(result).toEqual({ status: 'ok', version: 2 })
    expect(writes('insert', 'video_versions')[0].steps.values.basedOn).toBeNull()
  })
})

describe('createVariant', () => {
  it('reports a source that is missing or not owned', async () => {
    queue = [[]]

    expect(await db.createVariant(VIDEO_ID, 7, 'For Lounge.')).toEqual({ status: 'not_found' })
  })

  it('refuses a source that went back to its storyboard after a change to the brief', async () => {
    queue = [[{ id: VIDEO_ID, title: 'Refunds', brief: {}, storyboard: {}, stage: 'storyboard' }]]

    expect(await db.createVariant(VIDEO_ID, 7, 'For Lounge.')).toEqual({ status: 'invalid' })
    expect(calls).toHaveLength(1)
  })

  it('needs a version with a ready preview to start from', async () => {
    queue = [[{ id: VIDEO_ID, title: 'Refunds', brief: {}, storyboard: {}, stage: 'production' }], []]

    expect(await db.createVariant(VIDEO_ID, 7, 'For Lounge.')).toEqual({ status: 'conflict' })
  })

  it('copies no preview made from the storyboard before it was drafted again', async () => {
    queue = [
      [{ id: VIDEO_ID, title: 'Refunds', brief: {}, storyboard: {}, stage: 'production' }],
      [
        { id: 14, previewReady: false, basedOn: null, readSources: [] },
        { id: 12, previewReady: true, basedOn: null, readSources: [] },
      ],
    ]

    expect(await db.createVariant(VIDEO_ID, 7, 'For Lounge.')).toEqual({ status: 'conflict' })
    expect(writes('insert', 'videos')).toHaveLength(0)
  })

  it('creates a sibling in production with the assets, the files and the read sources of the newest preview', async () => {
    const asset = {
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      data: Buffer.from('<svg/>'),
      sha256: 'abc',
      source: { repo: 'acme/shop', path: 'public/logo.svg' },
    }
    const readSources = [{ repo: 'acme/shop', path: 'views/refunds' }]
    queue = [
      [
        {
          id: VIDEO_ID,
          userId: 7,
          title: 'Refunds',
          brief: { idea: 'x' },
          storyboard: { scenes: [] },
          stage: 'production',
        },
      ],
      [
        { id: 13, previewReady: false, basedOn: 12, readSources: [] },
        { id: 12, previewReady: true, basedOn: null, readSources },
      ],
      [],
      [asset],
      [],
      [{ id: 99 }],
      [{ path: 'scenes.js', content: 'R.video({})' }],
      [],
      [],
    ]

    const result = await db.createVariant(VIDEO_ID, 7, 'For Lounge.')

    expect(result.status).toBe('ok')
    const [video] = writes('insert', 'videos')
    expect(video.steps.values).toMatchObject({
      id: result.id,
      userId: 7,
      title: 'Refunds',
      stage: 'production',
      parentVideoId: VIDEO_ID,
      storyboard: { scenes: [] },
    })
    expect(writes('insert', 'video_assets')[0].steps.values).toEqual([{ ...asset, videoId: result.id }])
    expect(writes('insert', 'video_versions')[0].steps.values).toEqual({
      videoId: result.id,
      version: 1,
      kind: 'compose',
      status: 'queued',
      request: 'For Lounge.',
      readSources,
    })
    expect(writes('insert', 'video_files')[0].steps.values).toEqual([
      { path: 'scenes.js', content: 'R.video({})', versionId: 99 },
    ])
    expect(writes('insert', 'video_messages')[0].steps.values).toMatchObject({ role: 'user', version: 1 })
  })
})

describe('materializeVersionFiles', () => {
  it('leaves a first version empty', async () => {
    expect(await db.materializeVersionFiles({ id: 41, videoId: VIDEO_ID, basedOn: null })).toBe(false)
    expect(calls).toHaveLength(0)
  })

  it('keeps the files a version already has', async () => {
    queue = [[{ total: 3 }]]

    expect(await db.materializeVersionFiles({ id: 41, videoId: VIDEO_ID, basedOn: 1 })).toBe(false)
    expect(writes('insert', 'video_files')).toHaveLength(0)
  })

  it('does nothing when the base version is gone', async () => {
    queue = [[{ total: 0 }], []]

    expect(await db.materializeVersionFiles({ id: 41, videoId: VIDEO_ID, basedOn: 1 })).toBe(false)
  })

  it('copies the files and the read sources of the version it is based on', async () => {
    const readSources = [{ repo: 'acme/shop', path: 'views/refunds' }]
    queue = [[{ total: 0 }], [{ id: 40, readSources }], [{ path: 'data.js', content: 'R.DATA = {}' }], [], []]

    expect(await db.materializeVersionFiles({ id: 41, videoId: VIDEO_ID, basedOn: 1 })).toBe(true)
    expect(writes('insert', 'video_files')[0].steps.values).toEqual([
      { path: 'data.js', content: 'R.DATA = {}', versionId: 41 },
    ])
    const updates = writes('update', 'video_versions')
    expect(updates).toHaveLength(1)
    expect(updates[0].steps.set).toEqual({ readSources })
    expect(updates[0].steps.where).toEqual(eq(videoVersions.id, 41))
  })

  it('copies nothing when the base version has no files', async () => {
    queue = [[{ total: 0 }], [{ id: 40, readSources: [] }], [], []]

    expect(await db.materializeVersionFiles({ id: 41, videoId: VIDEO_ID, basedOn: 1 })).toBe(true)
    expect(writes('insert', 'video_files')).toHaveLength(0)
  })
})

describe('read sources', () => {
  it('lists the source files a version has read, or none when it is gone', async () => {
    const readSources = [{ repo: 'acme/shop', path: 'views/refunds' }]
    queue = [[{ readSources }], []]

    expect(await db.listReadSources(41)).toEqual(readSources)
    expect(await db.listReadSources(42)).toEqual([])
    expect(calls[0].steps.where).toEqual(eq(videoVersions.id, 41))
  })

  it('appends a source file to the read sources of the version', async () => {
    const source = { repo: 'acme/shop', path: 'views/refunds' }

    await db.addReadSource(41, source)

    const updates = writes('update', 'video_versions')
    expect(updates).toHaveLength(1)
    expect(dialect.sqlToQuery(updates[0].steps.set.readSources)).toMatchObject({
      sql: '"video_versions"."read_sources" || $1::jsonb',
      params: [JSON.stringify([source])],
    })
    expect(updates[0].steps.where).toEqual(eq(videoVersions.id, 41))
  })
})

describe('listVideoRequests', () => {
  it('lists the change requests of every version of the video and of the videos it was made from', async () => {
    queue = [{ rows: [{ request: 'Make it orange.' }, { request: 'For another shop.' }] }]

    expect(await db.listVideoRequests(VIDEO_ID)).toEqual(['Make it orange.', 'For another shop.'])

    const executes = calls.filter(call => call.op === 'execute')
    const { sql, params } = dialect.sqlToQuery(executes[0].query)

    expect(executes).toHaveLength(1)
    expect(params).toEqual([VIDEO_ID])
    expect(sql).toContain('"videos"."parent_video_id"')
  })
})

describe('voiceover script', () => {
  const script = [{ sceneId: 'aaaa1111', key: 'k1', text: 'Returns, sorted.', durationMs: 1800 }]

  it('stores the script a version plays', async () => {
    await db.saveVersionVoiceover(41, script)

    const updates = writes('update', 'video_versions')

    expect(updates).toHaveLength(1)
    expect(updates[0].steps.set).toEqual({ voiceover: script })
    expect(updates[0].steps.where).toEqual(eq(videoVersions.id, 41))
  })

  it('reads the script of a version by id, or null without one', async () => {
    queue = [[{ voiceover: script }], [{ voiceover: null }], []]

    expect(await db.getVersionVoiceover(41)).toEqual(script)
    expect(await db.getVersionVoiceover(42)).toBeNull()
    expect(await db.getVersionVoiceover(43)).toBeNull()
    expect(calls).toHaveLength(3)
    expect(calls[0].steps.where).toEqual(eq(videoVersions.id, 41))
  })

  it('reads the script of a version of a video by its number, or null', async () => {
    queue = [[{ voiceover: script }], []]

    expect(await db.findVersionVoiceover(VIDEO_ID, 1)).toEqual(script)
    expect(await db.findVersionVoiceover(VIDEO_ID, 9)).toBeNull()
    expect(calls).toHaveLength(2)
    expect(calls[0].steps.where).toEqual(and(eq(videoVersions.videoId, VIDEO_ID), eq(videoVersions.version, 1)))
  })
})

describe('claimNextVersion', () => {
  it('returns null when nothing is queued', async () => {
    queue = [[]]

    expect(await db.claimNextVersion()).toBeNull()
  })

  it('locks the oldest queued version, marks it running and returns it with its video', async () => {
    const video = { id: VIDEO_ID, userId: 7, title: 'Refunds', brief: {}, storyboard: {} }

    queue = [[{ id: 41 }], [{ id: 41, videoId: VIDEO_ID, version: 2 }], [video]]

    const job = await db.claimNextVersion()

    expect(job).toEqual({ id: 41, videoId: VIDEO_ID, version: 2, video })
    expect(calls[0].steps.for).toBe('update')
    expect(writes('update', 'video_versions')).toHaveLength(1)
    expect(writes('update', 'video_versions')[0].steps.set).toMatchObject({
      status: 'running',
      phase: 'preparing',
      error: null,
      cancelRequested: false,
      finishedAt: null,
    })
  })
})

describe('progress and outcomes', () => {
  it('saves progress only while running and returns the cancel flag', async () => {
    queue = [[{ cancelRequested: true }], []]

    expect(await db.saveVersionProgress(41, { progress: 10 })).toEqual({ cancelRequested: true })
    expect(await db.saveVersionProgress(41, { progress: 20 })).toBeNull()
    expect(writes('update', 'video_versions')[0].steps.set).toEqual({ progress: 10 })
  })

  it('makes a composed version ready without an MP4, with its duration, thumbnail, summary, brief, the storyboard it was composed on and message', async () => {
    const thumbnail = Buffer.from('jpg')
    const composedOn = { ...STORYBOARD, durationSeconds: 9 }

    queue = [[{ id: 41 }], [], [], []]

    const marked = await db.markPreviewReady(JOB, {
      summary: 'A tour.',
      durationMs: 7000,
      thumbnail,
      message: 'Version 2 is ready (0:07).',
      storyboard: composedOn,
    })

    expect(marked).toBe(true)

    const updates = writes('update', 'video_versions')

    expect(updates).toHaveLength(1)
    expect(updates[0].steps.set).toMatchObject({
      status: 'ready',
      previewReady: true,
      summary: 'A tour.',
      brief: BRIEF,
      storyboard: composedOn,
      durationMs: 7000,
      thumbnail,
      phase: null,
      progress: null,
    })
    expect(updates[0].steps.set).not.toHaveProperty('mp4')
    expect(updates[0].steps.set.finishedAt).toBeInstanceOf(Date)
    expect(writes('insert', 'video_messages').map(call => call.steps.values)).toEqual([
      { videoId: VIDEO_ID, role: 'assistant', content: 'A tour.', version: 2 },
      { videoId: VIDEO_ID, role: 'assistant', content: 'Version 2 is ready (0:07).', version: 2 },
    ])
  })

  it('starts the next version with the changes kept while this one was composed', async () => {
    queue = [
      [{ id: 41 }],
      [],
      [],
      [{ id: VIDEO_ID, pendingRequest: 'Orange.\n\nShorter.' }],
      [
        { id: 41, version: 2, status: 'ready', previewReady: true },
        { id: 40, version: 1, status: 'ready', previewReady: true },
      ],
      [],
      [],
      [],
    ]

    expect(
      await db.markPreviewReady(JOB, {
        summary: 'A tour.',
        durationMs: 1,
        thumbnail: null,
        message: 'x',
        storyboard: STORYBOARD,
      })
    ).toBe(true)
    expect(writes('insert', 'video_versions')[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      version: 3,
      kind: 'compose',
      status: 'queued',
      request: 'Orange.\n\nShorter.',
      basedOn: 2,
    })
    expect(writes('update', 'videos')[0].steps.set).toEqual({ pendingRequest: null })
  })

  it('keeps the changes for later when another version is already composing', async () => {
    queue = [
      [{ id: 41 }],
      [],
      [],
      [{ id: VIDEO_ID, pendingRequest: 'Orange.' }],
      [{ id: 42, version: 3, status: 'queued', previewReady: false }],
      [],
    ]

    expect(
      await db.markPreviewReady(JOB, {
        summary: 'A tour.',
        durationMs: 1,
        thumbnail: null,
        message: 'x',
        storyboard: STORYBOARD,
      })
    ).toBe(true)
    expect(writes('insert', 'video_versions')).toHaveLength(0)
    expect(writes('update', 'videos').map(call => call.steps.set)).not.toContainEqual({ pendingRequest: null })
  })

  it('stores nothing more for a version that was cancelled or deleted meanwhile', async () => {
    queue = [[]]

    expect(
      await db.markPreviewReady(JOB, {
        summary: 'A tour.',
        durationMs: 1,
        thumbnail: null,
        message: 'x',
        storyboard: STORYBOARD,
      })
    ).toBe(false)
    expect(writes('insert', 'video_messages')).toHaveLength(0)
  })

  it('fails a running version with its error and message', async () => {
    queue = [[{ id: 41 }], [], [], []]

    expect(await db.failVersion(JOB, { error: 'Boom.', message: 'Version 2 failed: Boom.' })).toBe(true)
    expect(writes('update', 'video_versions')[0].steps.set).toMatchObject({ status: 'failed', error: 'Boom.' })
    expect(writes('insert', 'video_messages')[0].steps.values.content).toBe('Version 2 failed: Boom.')
  })

  it('does not fail a version that stopped running', async () => {
    queue = [[]]

    expect(await db.failVersion(JOB, { error: 'Boom.', message: 'x' })).toBe(false)
  })

  it('marks a version cancelled', async () => {
    queue = [[{ id: 41 }], []]

    expect(await db.markVersionCancelled(41)).toBe(true)
    expect(await db.markVersionCancelled(41)).toBe(false)
    expect(writes('update', 'video_versions')[0].steps.set).toMatchObject({ status: 'cancelled', phase: null })
  })

  it('cancels the interrupted versions whose cancel was requested, then re-queues the rest to resume', async () => {
    queue = [[], [{ id: 1 }, { id: 2 }]]

    expect(await db.requeueInterruptedVersions()).toBe(2)
    const [cancelled, requeued] = writes('update', 'video_versions')
    expect(cancelled.steps.set).toMatchObject({ status: 'cancelled', phase: null, progress: null, step: null })
    expect(cancelled.steps.set.finishedAt).toBeInstanceOf(Date)
    expect(cancelled.steps.where).toEqual(
      and(eq(videoVersions.status, 'running'), eq(videoVersions.cancelRequested, true))
    )
    expect(requeued.steps.set).toMatchObject({ status: 'queued', resume: true })
    expect(requeued.steps.where).toEqual(eq(videoVersions.status, 'running'))
  })
})

describe('cancelLatestVersion', () => {
  it('reports a missing video', async () => {
    queue = [[]]

    expect(await db.cancelLatestVersion(VIDEO_ID, 7)).toEqual({ status: 'not_found' })
  })

  it('reports that nothing is queued or running', async () => {
    queue = [[{ id: VIDEO_ID }], [{ id: 5, status: 'ready' }]]

    expect(await db.cancelLatestVersion(VIDEO_ID, 7)).toEqual({ status: 'idle' })
  })

  it('cancels a queued version at once', async () => {
    queue = [[{ id: VIDEO_ID }], [{ id: 5, status: 'queued' }], []]

    expect(await db.cancelLatestVersion(VIDEO_ID, 7)).toEqual({ status: 'cancelled', versionId: 5 })
    expect(writes('update', 'video_versions')[0].steps.set).toMatchObject({ status: 'cancelled' })
  })

  it('asks a running version to stop', async () => {
    queue = [[{ id: VIDEO_ID }], [{ id: 5, status: 'running' }], []]

    expect(await db.cancelLatestVersion(VIDEO_ID, 7)).toEqual({ status: 'cancelling', versionId: 5 })
    expect(writes('update', 'video_versions')[0].steps.set).toEqual({ cancelRequested: true })
  })
})

describe('retryVersion', () => {
  it('re-queues a failed version of a video still in production to resume from its files', async () => {
    queue = [[{ id: 41 }]]

    expect(await db.retryVersion({ videoId: VIDEO_ID, userId: 7, version: 2 })).toBe('ok')

    const [update] = writes('update', 'video_versions')
    const { sql, params } = dialect.sqlToQuery(update.steps.where)

    expect(update.steps.set).toMatchObject({ status: 'queued', resume: true, error: null, cancelRequested: false })
    expect(sql).toContain(
      'exists (select 1 from "videos" where "videos"."id" = "video_versions"."video_id" and "videos"."stage" = $'
    )
    expect(sql).toContain('for share)')
    expect(params).toContain('production')
  })

  it('tells a version in the wrong state from a missing one', async () => {
    queue = [[], [{ id: 41 }], [], []]

    expect(await db.retryVersion({ videoId: VIDEO_ID, userId: 7, version: 2 })).toBe('conflict')
    expect(await db.retryVersion({ videoId: VIDEO_ID, userId: 7, version: 9 })).toBe('not_found')
  })
})

describe('reads', () => {
  it('lists the ids of the versions of an owned video that are composing or exporting', async () => {
    queue = [[{ id: 4 }, { id: 5 }]]

    expect(await db.listActiveVersionIds(VIDEO_ID, 7)).toEqual([4, 5])
  })

  it('lists versions, summaries and frames, and skips the queries for no ids', async () => {
    queue = [[{ id: 41 }], [{ videoId: VIDEO_ID, version: 1 }], [{ id: 3, versionId: 41 }]]

    expect(await db.listVersions(VIDEO_ID)).toEqual([{ id: 41 }])
    expect(await db.listVersionSummaries([VIDEO_ID])).toEqual([{ videoId: VIDEO_ID, version: 1 }])
    expect(await db.listFrames([41])).toEqual([{ id: 3, versionId: 41 }])
    expect(await db.listVersionSummaries([])).toEqual([])
    expect(await db.listFrames([])).toEqual([])
    expect(calls).toHaveLength(3)
  })

  it('reads each version with the storyboard it was made from, for its scenes', async () => {
    queue = [[{ id: 41, storyboard: { scenes: [] } }]]

    expect(await db.listVersions(VIDEO_ID)).toEqual([{ id: 41, storyboard: { scenes: [] } }])
    expect(calls).toHaveLength(1)
    expect(calls[0].fields.storyboard).toBe(videoVersions.storyboard)
    expect(dialect.sqlToQuery(calls[0].steps.where).params).toEqual([VIDEO_ID])
  })

  it('reads the size of the project only for versions whose preview is ready, without the file itself', async () => {
    queue = [[]]

    await db.listVersionSummaries([VIDEO_ID])

    const [{ fields, steps }] = calls
    expect(dialect.sqlToQuery(steps.leftJoin)).toMatchObject({
      sql: '("video_files"."version_id" = "video_versions"."id" and "video_files"."path" = $1 and "video_versions"."preview_ready" = $2)',
      params: ['project.json', true],
    })
    expect(Object.keys(fields)).not.toContain('content')
    expect(dialect.sqlToQuery(fields.width.getSQL()).sql).toBe('substring("video_files"."content" from $1::text)')
    expect(fields.width.decoder.mapFromDriverValue('1080')).toBe(1080)
  })

  it.each([
    ['width', 1080],
    ['height', 1920],
  ])('finds the %s in a project.json', async (key, expected) => {
    queue = [[]]
    const project = JSON.stringify({ title: 'Say "width": 5', width: 1080, height: 1920, fps: 30 }, null, 2)

    await db.listVersionSummaries([VIDEO_ID])

    const [pattern] = dialect.sqlToQuery(calls[0].fields[key].getSQL()).params
    expect(Number(new RegExp(pattern).exec(project)[1])).toBe(expected)
  })

  it('counts the place of a version in the queue', async () => {
    queue = [[{ position: 3 }]]

    expect(await db.getQueuePosition(41)).toBe(3)
  })

  it('says first in line for a version claimed between the reads', async () => {
    queue = [[{ position: 0 }]]

    expect(await db.getQueuePosition(41)).toBe(1)
  })

  it('lists the versions an instant can point to, with the storyboard each one was made from', async () => {
    const rows = [{ id: 41, version: 1, previewReady: true, durationMs: 7000, storyboard: { scenes: [] } }]
    queue = [rows]

    expect(await db.listInstantVersions(VIDEO_ID)).toEqual(rows)
    expect(Object.keys(calls[0].fields)).toEqual(['id', 'version', 'previewReady', 'durationMs', 'storyboard'])
    expect(dialect.sqlToQuery(calls[0].steps.where).params).toEqual([VIDEO_ID])
  })

  it('reads the summary of a version and the brief it was composed with', async () => {
    queue = [[{ summary: 'A tour.', brief: BRIEF }], []]

    expect(await db.getBaseVersion(VIDEO_ID, 1)).toEqual({ summary: 'A tour.', brief: BRIEF })
    expect(await db.getBaseVersion(VIDEO_ID, 9)).toBeNull()
  })

  it('reads an owned version', async () => {
    queue = [[{ id: 41, previewReady: true }], []]

    expect(await db.getOwnedVersion({ videoId: VIDEO_ID, userId: 7, version: 1 })).toEqual({
      id: 41,
      previewReady: true,
    })
    expect(await db.getOwnedVersion({ videoId: VIDEO_ID, userId: 7, version: 9 })).toBeNull()
  })

  it('reads the title and the voiceover script of an owned version whose preview is ready, or null', async () => {
    const voiceover = [{ sceneId: 'aaaa1111', text: 'Hi.', from: 0.4, to: 1 }]

    queue = [[{ title: 'Refunds', voiceover }], []]

    expect(await db.getOwnedVersionVoiceover({ videoId: VIDEO_ID, userId: 7, version: 1 })).toEqual({
      title: 'Refunds',
      voiceover,
    })
    expect(await db.getOwnedVersionVoiceover({ videoId: VIDEO_ID, userId: 8, version: 1 })).toBeNull()
    expect(calls).toHaveLength(2)
    expect(dialect.sqlToQuery(calls[0].steps.where)).toEqual({
      sql: '(("videos"."id" = $1 and "videos"."user_id" = $2) and "video_versions"."version" = $3 and "video_versions"."preview_ready" = $4)',
      params: [VIDEO_ID, 7, 1, true],
      typings: expect.anything(),
    })
  })

  it('reads the MP4 or the thumbnail with the title, or null when it is gone', async () => {
    const data = Buffer.from('mp4')
    queue = [[{ title: 'Refunds', data }], [{ title: 'Refunds', data: null }], []]

    expect(await db.getVersionMedia({ videoId: VIDEO_ID, userId: 7, version: 1, kind: 'video' })).toEqual({
      title: 'Refunds',
      data,
    })
    expect(await db.getVersionMedia({ videoId: VIDEO_ID, userId: 7, version: 1, kind: 'thumbnail' })).toBeNull()
    expect(await db.getVersionMedia({ videoId: VIDEO_ID, userId: 7, version: 2, kind: 'video' })).toBeNull()
  })
})
