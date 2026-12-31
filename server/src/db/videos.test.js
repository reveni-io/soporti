import { describe, it, expect, vi, beforeEach } from 'vitest'
import { and, eq, inArray, notInArray } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
let calls = []

function tableName(ref) {
  return ref?.[Symbol.for('drizzle:Name')] ?? null
}

function makeChain(op, target) {
  const call = { op, target: tableName(target), steps: {} }
  calls.push(call)
  const chain = {
    from: table => {
      call.target = tableName(table)
      return chain
    },
    where: condition => {
      call.steps.where = condition
      return chain
    },
    leftJoin: (table, condition) => {
      call.steps.leftJoin = condition
      return chain
    },
    orderBy: () => chain,
    limit: () => chain,
    for: mode => {
      call.steps.for = mode
      return chain
    },
    set: v => {
      call.steps.set = v
      return chain
    },
    values: v => {
      call.steps.values = v
      return chain
    },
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
  select: columns => {
    const chain = makeChain('select')
    calls.at(-1).columns = columns

    return chain
  },
  insert: table => makeChain('insert', table),
  update: table => makeChain('update', table),
  delete: table => makeChain('delete', table),
  transaction: fn => fn(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { videos, videoMessages, videoVersions } = await import('./schema.js')
const {
  createVideo,
  listVideoSummaries,
  getVideo,
  claimStoryboardDraft,
  saveStoryboard,
  editStoryboard,
  editBrief,
  listMessageAttachments,
  listMessageInstants,
  failStoryboard,
  failInterruptedStoryboards,
  deleteVideo,
} = await import('./videos.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const BRIEF = { idea: 'Refunds in one click', format: '16:9', durationSeconds: 30 }
const STORYBOARD = { title: 'Refunds', scenes: [] }
const EDITED = { ...BRIEF, durationSeconds: 60 }
const LOCKED = { stage: 'storyboard', brief: BRIEF, storyboard: STORYBOARD, storyboardBrief: null }
const PULL_REQUEST_TITLE = 'Add recurring orders'
const DIALECT = new PgDialect()

function ownedInStage(stage) {
  return and(and(eq(videos.id, VIDEO_ID), eq(videos.userId, 7)), eq(videos.stage, stage))
}

beforeEach(() => {
  queue = []
  calls = []
})

describe('createVideo', () => {
  it('inserts the video in the drafting stage and returns its id', async () => {
    queue = [[{ id: VIDEO_ID }]]

    const id = await createVideo(7, { title: 'Refunds', brief: BRIEF })

    expect(id).toBe(VIDEO_ID)
    expect(calls).toHaveLength(1)
    expect(calls[0].target).toBe('videos')
    expect(calls[0].steps.values).toMatchObject({
      userId: 7,
      title: 'Refunds',
      brief: BRIEF,
      stage: 'drafting',
      parentVideoId: null,
    })
  })
})

describe('listVideoSummaries', () => {
  it('lists only the videos of the user', async () => {
    const rows = [{ id: VIDEO_ID, title: 'Refunds' }]
    queue = [rows]

    expect(await listVideoSummaries(7)).toEqual(rows)
    expect(calls[0].steps.where).toEqual(eq(videos.userId, 7))
  })

  it('reads the length of each storyboard as a number', async () => {
    queue = [[]]

    await listVideoSummaries(7)

    expect(calls).toHaveLength(1)

    const { sql } = DIALECT.sqlToQuery(calls[0].columns.storyboardSeconds.getSQL())

    expect(sql).toBe(`("videos"."storyboard" ->> 'durationSeconds')::double precision`)
  })

  it('looks for the original of a variant only among the videos of the same user', async () => {
    queue = [[]]

    await listVideoSummaries(7)

    const { sql, params } = DIALECT.sqlToQuery(calls[0].steps.leftJoin)
    expect(sql).toContain('"parent_videos"."user_id" = $1')
    expect(params).toEqual([7])
  })
})

describe('getVideo', () => {
  it('returns the video with its messages', async () => {
    const messages = [{ id: 1, role: 'user', content: 'Shorter intro', version: null }]
    queue = [[{ id: VIDEO_ID, title: 'Refunds' }], messages]

    const video = await getVideo(VIDEO_ID, 7)

    expect(video).toEqual({ id: VIDEO_ID, title: 'Refunds', messages })
    expect(calls[0].steps.where).toEqual(and(eq(videos.id, VIDEO_ID), eq(videos.userId, 7)))
    expect(calls[1].target).toBe('video_messages')
  })

  it('reads the files of each message without the text of its documents', async () => {
    queue = [[{ id: VIDEO_ID, title: 'Refunds' }], []]

    await getVideo(VIDEO_ID, 7)

    expect(calls).toHaveLength(2)

    const { sql } = DIALECT.sqlToQuery(calls[1].columns.attachments.getSQL())

    expect(sql).toBe(
      `(select coalesce(jsonb_agg(file.item - 'text' order by file.position), '[]'::jsonb) from jsonb_array_elements("video_messages"."attachments") with ordinality as file(item, position))`
    )
  })

  it('reads the text of the documents too when asked for it', async () => {
    queue = [[{ id: VIDEO_ID, title: 'Refunds' }], []]

    await getVideo(VIDEO_ID, 7, { withDocumentText: true })

    expect(calls).toHaveLength(2)
    expect(calls[1].columns.attachments).toBe(videoMessages.attachments)
  })

  it('numbers the scenes of a storyboard written before scenes had ids', async () => {
    queue = [[{ id: VIDEO_ID, storyboard: { title: 'Refunds', scenes: [{ title: 'One' }, { title: 'Two' }] } }], []]

    const video = await getVideo(VIDEO_ID, 7)

    expect(video.storyboard.scenes.map(scene => scene.id)).toEqual(['scene-1', 'scene-2'])
  })

  it('returns null without loading messages when the video is missing or not owned', async () => {
    queue = [[]]

    expect(await getVideo(VIDEO_ID, 7)).toBeNull()
    expect(calls).toHaveLength(1)
  })
})

describe('listMessageAttachments', () => {
  it('lists the files of the messages of a video that carry any, with their version', async () => {
    const rows = [{ version: 2, attachments: [{ name: 'logo.png', imageId: 'img-1' }] }]
    queue = [rows]

    expect(await listMessageAttachments(VIDEO_ID)).toEqual(rows)

    expect(calls).toHaveLength(1)
    expect(calls[0].target).toBe('video_messages')

    const { sql, params } = DIALECT.sqlToQuery(calls[0].steps.where)
    expect(sql).toBe('("video_messages"."video_id" = $1 and jsonb_array_length("video_messages"."attachments") > 0)')
    expect(params).toEqual([VIDEO_ID])
  })
})

describe('listMessageInstants', () => {
  it('lists the instants of the messages sent for one version, in order', async () => {
    const first = { version: 1, second: 4.5, scene: { id: 'hook', title: 'Hook' } }
    const second = { version: 1, second: 9, scene: null }
    queue = [[{ instants: [first] }, { instants: [second] }]]

    expect(await listMessageInstants(VIDEO_ID, 2)).toEqual([first, second])

    expect(calls).toHaveLength(1)
    expect(calls[0].target).toBe('video_messages')

    const { sql, params } = DIALECT.sqlToQuery(calls[0].steps.where)
    expect(sql).toBe(
      '("video_messages"."video_id" = $1 and "video_messages"."version" = $2 and jsonb_array_length("video_messages"."instants") > 0)'
    )
    expect(params).toEqual([VIDEO_ID, 2])
  })
})

describe('claimStoryboardDraft', () => {
  it('moves a storyboard-stage video to drafting and stores the message with its files', async () => {
    const attachments = [{ name: 'logo.png', imageId: 'img-1' }]

    queue = [[{ id: VIDEO_ID }], []]

    expect(await claimStoryboardDraft(VIDEO_ID, 7, { message: { content: 'Shorter intro', attachments } })).toBe(true)

    expect(calls).toHaveLength(2)
    expect(calls[0].steps.where).toEqual(ownedInStage('storyboard'))
    expect(calls[0].steps.set).toMatchObject({ stage: 'drafting', storyboardError: null })
    expect(calls[1].target).toBe('video_messages')
    expect(calls[1].steps.values).toEqual({ videoId: VIDEO_ID, role: 'user', content: 'Shorter intro', attachments })
  })

  it('stores no message when there is no request', async () => {
    queue = [[{ id: VIDEO_ID }]]

    expect(await claimStoryboardDraft(VIDEO_ID, 7)).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('returns false when the video is not in the storyboard stage', async () => {
    queue = [[]]

    expect(await claimStoryboardDraft(VIDEO_ID, 7, { message: { content: 'Shorter intro', attachments: [] } })).toBe(
      false
    )
    expect(calls).toHaveLength(1)
  })
})

describe('saveStoryboard', () => {
  it('saves the storyboard with the brief it was drafted with, leaves drafting and adds the assistant reply', async () => {
    queue = [[{ id: VIDEO_ID }], []]

    const notices = { missingImages: ['Acme Pay'], missingLibraries: [] }

    const saved = await saveStoryboard(VIDEO_ID, 7, {
      title: 'Refunds',
      storyboard: STORYBOARD,
      notices,
      reply: 'Here it is.',
      brief: BRIEF,
    })

    expect(saved).toBe(true)
    expect(calls[0].steps.where).toEqual(ownedInStage('drafting'))
    expect(calls[0].steps.set).toMatchObject({
      title: 'Refunds',
      storyboard: STORYBOARD,
      storyboardNotices: notices,
      storyboardBrief: BRIEF,
      stage: 'storyboard',
      storyboardError: null,
    })
    expect(calls[1].steps.values).toEqual({ videoId: VIDEO_ID, role: 'assistant', content: 'Here it is.' })
  })

  it('adds no message when the video is no longer drafting', async () => {
    queue = [[]]

    expect(await saveStoryboard(VIDEO_ID, 7, { title: 'Refunds', storyboard: STORYBOARD, reply: 'Hi' })).toBe(false)
    expect(calls).toHaveLength(1)
  })
})

describe('editStoryboard', () => {
  const LEGACY = { title: 'Refunds', scenes: [{ title: 'One' }, { title: 'Two' }] }

  function keepFirst(storyboard) {
    return { value: { ...storyboard, scenes: storyboard.scenes.slice(0, 1) } }
  }

  it('locks the owned video, applies the edit to its storyboard and saves the result', async () => {
    queue = [[{ stage: 'storyboard', storyboard: LEGACY }], []]

    expect(await editStoryboard(VIDEO_ID, 7, keepFirst)).toEqual({ status: 'ok' })

    expect(calls).toHaveLength(2)
    expect(calls[0].steps.where).toEqual(and(eq(videos.id, VIDEO_ID), eq(videos.userId, 7)))
    expect(calls[0].steps.for).toBe('update')
    expect(calls[1].op).toBe('update')
    expect(calls[1].steps.where).toEqual(and(eq(videos.id, VIDEO_ID), eq(videos.userId, 7)))
    expect(calls[1].steps.set).toEqual({
      storyboard: { title: 'Refunds', scenes: [{ title: 'One', id: 'scene-1' }] },
      updatedAt: expect.any(Date),
    })
  })

  it('returns not found for a video that is missing or not owned', async () => {
    queue = [[]]

    expect(await editStoryboard(VIDEO_ID, 7, keepFirst)).toEqual({ status: 'not_found' })
    expect(calls).toHaveLength(1)
  })

  it('refuses to edit outside the storyboard stage or without a storyboard, saying which stage it is in', async () => {
    queue = [[{ stage: 'drafting', storyboard: LEGACY }], [{ stage: 'production', storyboard: LEGACY }]]

    expect(await editStoryboard(VIDEO_ID, 7, keepFirst)).toEqual({ status: 'conflict', stage: 'drafting' })
    expect(await editStoryboard(VIDEO_ID, 7, keepFirst)).toEqual({ status: 'conflict', stage: 'production' })

    queue = [[{ stage: 'storyboard', storyboard: null }]]

    expect(await editStoryboard(VIDEO_ID, 7, keepFirst)).toEqual({ status: 'conflict', stage: 'storyboard' })
    expect(calls.filter(call => call.op === 'update')).toHaveLength(0)
  })

  it('saves nothing when the edit does not fit the storyboard', async () => {
    queue = [[{ stage: 'storyboard', storyboard: LEGACY }]]

    const result = await editStoryboard(VIDEO_ID, 7, () => {
      return { error: 'A scene of the edit is no longer in the storyboard.' }
    })

    expect(result).toEqual({ status: 'invalid', error: 'A scene of the edit is no longer in the storyboard.' })
    expect(calls).toHaveLength(1)
  })
})

describe('editBrief', () => {
  function plan(redraft) {
    return vi.fn(() => ({ brief: EDITED, redraft }))
  }

  it('locks the owned video, saves the brief and keeps the one the storyboard was drafted with', async () => {
    const planEdit = plan(false)
    queue = [[LOCKED], [], []]

    expect(await editBrief(VIDEO_ID, 7, planEdit)).toEqual({ status: 'ok', redraft: false })

    expect(calls[0].steps.where).toEqual(and(eq(videos.id, VIDEO_ID), eq(videos.userId, 7)))
    expect(calls[0].steps.for).toBe('update')
    expect(calls[1].target).toBe('video_versions')
    expect(calls[1].steps.where).toEqual(
      and(eq(videoVersions.videoId, VIDEO_ID), inArray(videoVersions.status, ['queued', 'running']))
    )
    expect(planEdit).toHaveBeenCalledTimes(1)
    expect(planEdit).toHaveBeenCalledWith({ ...LOCKED, storyboard: { ...STORYBOARD, scenes: [] } })
    expect(calls[2].steps.set).toEqual({ brief: EDITED, storyboardBrief: BRIEF, updatedAt: expect.any(Date) })
  })

  it('names the video after the pull request a changed link points to, with the brief', async () => {
    queue = [[LOCKED], [], []]

    const planEdit = vi.fn(() => ({ brief: EDITED, title: PULL_REQUEST_TITLE, redraft: false }))

    expect(await editBrief(VIDEO_ID, 7, planEdit)).toEqual({ status: 'ok', redraft: false })
    expect(calls[2].steps.set).toEqual({
      brief: EDITED,
      storyboardBrief: BRIEF,
      title: PULL_REQUEST_TITLE,
      updatedAt: expect.any(Date),
    })
  })

  it('sends the video back to drafting when the change redoes the storyboard, even from production', async () => {
    const drafted = { ...BRIEF, pace: 'fast' }
    queue = [[{ ...LOCKED, stage: 'production', storyboardBrief: drafted }], [], []]

    expect(await editBrief(VIDEO_ID, 7, plan(true))).toEqual({ status: 'ok', redraft: true })
    expect(calls[2].steps.set).toEqual({
      brief: EDITED,
      storyboardBrief: drafted,
      stage: 'drafting',
      storyboardError: null,
      updatedAt: expect.any(Date),
    })
  })

  it('saves nothing when nothing changed, even while a version is being made', async () => {
    queue = [[{ ...LOCKED, stage: 'production' }]]

    expect(await editBrief(VIDEO_ID, 7, () => null)).toEqual({ status: 'idle' })
    expect(calls).toHaveLength(1)
  })

  it('refuses while the storyboard is drafted', async () => {
    const planEdit = plan(true)
    queue = [[{ ...LOCKED, stage: 'drafting' }]]

    expect(await editBrief(VIDEO_ID, 7, planEdit)).toEqual({ status: 'conflict' })
    expect(planEdit).not.toHaveBeenCalled()
    expect(calls).toHaveLength(1)
  })

  it('refuses a change while a version is queued or being made', async () => {
    const planEdit = plan(true)
    queue = [[{ ...LOCKED, stage: 'production' }], [{ id: 41 }]]

    expect(await editBrief(VIDEO_ID, 7, planEdit)).toEqual({ status: 'composing' })
    expect(planEdit).toHaveBeenCalledTimes(1)
    expect(planEdit).toHaveBeenCalledWith({ ...LOCKED, stage: 'production', storyboard: { ...STORYBOARD, scenes: [] } })
    expect(calls.filter(call => call.op === 'update')).toHaveLength(0)
  })

  it('returns not found for a video that is missing or not owned', async () => {
    queue = [[]]

    expect(await editBrief(VIDEO_ID, 7, plan(true))).toEqual({ status: 'not_found' })
    expect(calls).toHaveLength(1)
  })
})

describe('failStoryboard', () => {
  it('returns the drafting video to the storyboard stage with the error', async () => {
    queue = [[{ id: VIDEO_ID }]]

    expect(await failStoryboard(VIDEO_ID, 7, 'Try again.')).toBe(true)
    expect(calls[0].steps.where).toEqual(ownedInStage('drafting'))
    expect(calls[0].steps.set).toMatchObject({ stage: 'storyboard', storyboardError: 'Try again.' })
  })

  it('returns false when the video is gone', async () => {
    queue = [[]]

    expect(await failStoryboard(VIDEO_ID, 7, 'Try again.')).toBe(false)
  })
})

describe('failInterruptedStoryboards', () => {
  it('moves every drafting video but the active ones to the storyboard stage and counts them', async () => {
    queue = [[{ id: VIDEO_ID }, { id: 'other' }]]

    expect(await failInterruptedStoryboards('Interrupted.', ['active'])).toBe(2)
    expect(calls[0].steps.where).toEqual(and(eq(videos.stage, 'drafting'), notInArray(videos.id, ['active'])))
    expect(calls[0].steps.set).toMatchObject({ stage: 'storyboard', storyboardError: 'Interrupted.' })
  })
})

describe('deleteVideo', () => {
  it('deletes an owned video', async () => {
    queue = [[{ id: VIDEO_ID }]]

    expect(await deleteVideo(VIDEO_ID, 7)).toBe(true)
    expect(calls[0].steps.where).toEqual(and(eq(videos.id, VIDEO_ID), eq(videos.userId, 7)))
  })

  it('returns false when the video is missing or not owned', async () => {
    queue = [[]]

    expect(await deleteVideo(VIDEO_ID, 7)).toBe(false)
  })
})
