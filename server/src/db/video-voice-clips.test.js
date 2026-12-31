import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
let calls = []

function tableName(ref) {
  return ref?.[Symbol.for('drizzle:Name')] ?? null
}

function makeChain(op, target) {
  const call = { op, target: tableName(target), steps: {} }

  calls.push(call)

  function record(name) {
    return value => {
      call.steps[name] = value

      return chain
    }
  }

  const chain = {
    from: table => {
      call.target = tableName(table)

      return chain
    },
    where: record('where'),
    values: record('values'),
    onConflictDoNothing: record('onConflict'),
    for: record('for'),
    limit: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])

      return promise.then(resolve, reject)
    },
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  insert: table => makeChain('insert', table),
  delete: table => makeChain('delete', table),
  transaction: fn => fn(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const {
  findVoiceClipDurations,
  listVoiceClipDurations,
  pruneVoiceClips,
  readVoiceClip,
  readVoiceClips,
  saveVoiceClip,
} = await import('./video-voice-clips.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const DIALECT = new PgDialect()

function render(condition) {
  const { sql, params } = DIALECT.sqlToQuery(condition)

  return { sql, params }
}

beforeEach(() => {
  queue = []
  calls = []
})

describe('findVoiceClipDurations', () => {
  it('maps the stored clips of the video among the keys to their duration', async () => {
    queue = [[{ key: 'k1', durationMs: 2100 }]]

    const durations = await findVoiceClipDurations(VIDEO_ID, ['k1', 'k2'])

    expect(durations).toEqual(new Map([['k1', 2100]]))
    expect(calls).toHaveLength(1)
    expect(calls[0].target).toBe('video_voice_clips')
    expect(render(calls[0].steps.where)).toEqual({
      sql: '("video_voice_clips"."video_id" = $1 and "video_voice_clips"."key" in ($2, $3))',
      params: [VIDEO_ID, 'k1', 'k2'],
    })
  })

  it('asks for nothing without keys', async () => {
    expect(await findVoiceClipDurations(VIDEO_ID, [])).toEqual(new Map())
    expect(calls).toEqual([])
  })
})

describe('listVoiceClipDurations', () => {
  it('maps every stored clip of the video to its duration', async () => {
    queue = [
      [
        { key: 'k1', durationMs: 2100 },
        { key: 'k2', durationMs: 900 },
      ],
    ]

    const durations = await listVoiceClipDurations(VIDEO_ID)

    expect(durations).toEqual(
      new Map([
        ['k1', 2100],
        ['k2', 900],
      ])
    )
    expect(calls).toHaveLength(1)
    expect(render(calls[0].steps.where)).toEqual({ sql: '"video_voice_clips"."video_id" = $1', params: [VIDEO_ID] })
  })
})

describe('readVoiceClip', () => {
  it('reads the audio of a clip of the video, or null', async () => {
    const pcm = Buffer.from([1, 2, 3, 4])

    queue = [[{ pcm }], []]

    expect(await readVoiceClip(VIDEO_ID, 'k1')).toBe(pcm)
    expect(await readVoiceClip(VIDEO_ID, 'k2')).toBeNull()
    expect(calls).toHaveLength(2)
    expect(render(calls[0].steps.where).params).toEqual([VIDEO_ID, 'k1'])
  })
})

describe('readVoiceClips', () => {
  it('reads the audio of the clips of the video by key', async () => {
    const pcm = Buffer.from([1, 2, 3, 4])

    queue = [[{ key: 'k1', pcm }]]

    const clips = await readVoiceClips(VIDEO_ID, ['k1', 'k2'])

    expect(clips).toEqual(new Map([['k1', pcm]]))
    expect(calls).toHaveLength(1)
    expect(render(calls[0].steps.where)).toEqual({
      sql: '("video_voice_clips"."video_id" = $1 and "video_voice_clips"."key" in ($2, $3))',
      params: [VIDEO_ID, 'k1', 'k2'],
    })
  })

  it('reads nothing without keys', async () => {
    expect(await readVoiceClips(VIDEO_ID, [])).toEqual(new Map())
    expect(calls).toHaveLength(0)
  })
})

describe('saveVoiceClip', () => {
  it('stores the clip with its voice once per key', async () => {
    const pcm = Buffer.from([1, 2])

    await saveVoiceClip({
      videoId: VIDEO_ID,
      key: 'k1',
      text: 'Hello.',
      voice: { provider: 'cartesia', id: 'voice-clara' },
      pcm,
      durationMs: 1200,
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ op: 'insert', target: 'video_voice_clips' })
    expect(calls[0].steps.values).toEqual({
      videoId: VIDEO_ID,
      key: 'k1',
      text: 'Hello.',
      provider: 'cartesia',
      voice: 'voice-clara',
      pcm,
      durationMs: 1200,
    })
    expect(calls[0].steps.onConflict.target.map(column => column.name)).toEqual(['video_id', 'key'])
  })
})

describe('pruneVoiceClips', () => {
  const storyboard = { scenes: [{ narration: 'Hello.' }, { narration: 'Bye.' }] }

  it('locks the video, reads its storyboard and deletes the clips of texts it no longer says', async () => {
    const keptTexts = vi.fn().mockReturnValue(['Hello.', 'Bye.'])

    queue = [[{ storyboard }], [], []]

    await pruneVoiceClips(VIDEO_ID, keptTexts)

    expect(calls).toHaveLength(3)
    expect(calls[0]).toMatchObject({ op: 'select', target: 'videos', steps: { for: 'update' } })
    expect(render(calls[0].steps.where)).toEqual({ sql: '"videos"."id" = $1', params: [VIDEO_ID] })
    expect(keptTexts).toHaveBeenCalledTimes(1)
    expect(keptTexts).toHaveBeenCalledWith(storyboard)
    expect(calls[1]).toMatchObject({ op: 'select', target: 'video_versions' })
    expect(render(calls[1].steps.where)).toEqual({
      sql: '("video_versions"."video_id" = $1 and "video_versions"."voiceover" is not null)',
      params: [VIDEO_ID],
    })
    expect(calls[2]).toMatchObject({ op: 'delete', target: 'video_voice_clips' })
    expect(render(calls[2].steps.where)).toEqual({
      sql: '("video_voice_clips"."video_id" = $1 and "video_voice_clips"."text" not in ($2, $3))',
      params: [VIDEO_ID, 'Hello.', 'Bye.'],
    })
  })

  it('keeps the clips a version still plays, even when the storyboard no longer says them', async () => {
    const script = [{ sceneId: 'aaaa1111', key: 'k1', text: 'Old hello.', durationMs: 900 }]

    queue = [[{ storyboard }], [{ voiceover: script }, { voiceover: [{ ...script[0], text: 'Hello.' }] }], []]

    await pruneVoiceClips(VIDEO_ID, () => ['Hello.'])

    expect(calls).toHaveLength(3)
    expect(render(calls[2].steps.where)).toEqual({
      sql: '("video_voice_clips"."video_id" = $1 and "video_voice_clips"."text" not in ($2, $3))',
      params: [VIDEO_ID, 'Hello.', 'Old hello.'],
    })
  })

  it('deletes every clip of the video when neither its storyboard nor a version says anything', async () => {
    queue = [[{ storyboard }], [], []]

    await pruneVoiceClips(VIDEO_ID, () => [])

    expect(calls).toHaveLength(3)
    expect(render(calls[2].steps.where)).toEqual({
      sql: '"video_voice_clips"."video_id" = $1',
      params: [VIDEO_ID],
    })
  })

  it('deletes nothing when the video or its storyboard is gone', async () => {
    const keptTexts = vi.fn()

    queue = [[], [{ storyboard: null }]]

    await pruneVoiceClips(VIDEO_ID, keptTexts)
    await pruneVoiceClips(VIDEO_ID, keptTexts)

    expect(calls).toHaveLength(2)
    expect(calls.every(call => call.op === 'select')).toBe(true)
    expect(keptTexts).not.toHaveBeenCalled()
  })
})
