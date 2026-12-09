import { describe, it, expect, beforeEach, vi } from 'vitest'
import { notionPages } from './schema.js'

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }
  calls.push(call)
  const record = step => value => {
    call.steps[step] = value
    return chain
  }
  const chain = {
    from: () => chain,
    where: () => chain,
    orderBy: (...columns) => {
      call.orderBy = columns
      return chain
    },
    limit: record('limit'),
    offset: record('offset'),
    values: record('values'),
    set: record('set'),
    onConflictDoUpdate: record('onConflictDoUpdate'),
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(queue.shift() ?? []).then(resolve, reject),
  }
  return chain
}

vi.mock('./index.js', () => ({
  getDb: () => ({
    select: () => makeChain('select'),
    insert: () => makeChain('insert'),
    update: () => makeChain('update'),
    delete: () => makeChain('delete'),
  }),
}))

const {
  countNotionPages,
  deleteAllNotionPages,
  deleteNotionPagesNotSeenSince,
  getIndexedPages,
  listNotionPagesWithUnreadBlocks,
  markNotionPagesSeen,
  searchIndexedNotionPages,
  upsertNotionPage,
} = await import('./notion-pages.js')

const SEEN_AT = new Date('2026-12-09T12:00:00.000Z')
const EDITED_AT = new Date('2026-12-01T10:00:00.000Z')

describe('notion pages', () => {
  beforeEach(() => {
    queue = []
    calls = []
  })

  it('inserts a page and updates the same fields when it is already indexed', async () => {
    await upsertNotionPage({
      id: 'a',
      title: 'Política',
      url: 'https://app.notion.com/p/a',
      content: '# Política',
      lastEditedAt: EDITED_AT,
      unreadBlocks: 1,
      unreadBlockList: [{ id: 'b1', url: 'https://app.notion.com/p/a#b1', context: 'Intro' }],
      seenAt: SEEN_AT,
      dataSourceId: 'ds',
      databaseTitle: 'Procesos',
      searchTitle: 'politica',
      searchContent: '# politica',
      searchDatabase: 'procesos',
    })

    const [{ op, steps }] = calls
    expect(op).toBe('insert')
    expect(steps.values).toMatchObject({
      id: 'a',
      title: 'Política',
      unreadBlocks: 1,
      unreadBlockList: [{ id: 'b1', url: 'https://app.notion.com/p/a#b1', context: 'Intro' }],
      seenAt: SEEN_AT,
    })
    expect(steps.values.search).toBeDefined()
    expect(steps.onConflictDoUpdate.set).toMatchObject({
      title: 'Política',
      content: '# Política',
      seenAt: SEEN_AT,
      dataSourceId: 'ds',
      databaseTitle: 'Procesos',
    })
    expect(steps.onConflictDoUpdate.set.id).toBeUndefined()
  })

  it('maps each indexed id to its last edit time, its unread blocks and the name of its database', async () => {
    queue.push([{ id: 'a', lastEditedAt: EDITED_AT, unreadBlocks: 2, databaseTitle: 'Merchants' }])

    const indexed = await getIndexedPages(['a', 'b'])

    expect(indexed).toEqual(
      new Map([['a', { editedAt: EDITED_AT.getTime(), unreadBlocks: 2, databaseTitle: 'Merchants' }]])
    )
  })

  it('returns no edit times without querying when there are no ids', async () => {
    expect(await getIndexedPages([])).toEqual(new Map())
    expect(calls).toEqual([])
  })

  it('marks pages as seen', async () => {
    await markNotionPagesSeen(['a'], SEEN_AT)

    expect(calls).toEqual([{ op: 'update', steps: { set: { seenAt: SEEN_AT } } }])
  })

  it('marks nothing without querying when there are no ids', async () => {
    await markNotionPagesSeen([], SEEN_AT)

    expect(calls).toEqual([])
  })

  it('deletes the pages a sweep did not see and counts them', async () => {
    queue.push([{ id: 'a' }, { id: 'b' }])

    expect(await deleteNotionPagesNotSeenSince(SEEN_AT)).toBe(2)
    expect(calls.map(call => call.op)).toEqual(['delete'])
  })

  it('deletes every indexed page', async () => {
    await deleteAllNotionPages()

    expect(calls).toEqual([{ op: 'delete', steps: {} }])
  })

  it('returns a page of matches in a stable order, the page id breaking ties between equal matches', async () => {
    const rows = [{ id: 'a', title: 'Política', url: 'u', content: 'c', lastEditedAt: EDITED_AT }]
    queue.push(rows)

    expect(await searchIndexedNotionPages('politica:*', { offset: 20, limit: 21 })).toEqual(rows)
    expect(calls[0].steps).toEqual({ limit: 21, offset: 20 })
    expect(calls[0].orderBy).toHaveLength(3)
    expect(calls[0].orderBy.at(-1)).toBe(notionPages.id)
  })

  it('counts the indexed pages and database rows apart', async () => {
    queue.push([{ pages: 1200, rows: 300 }])

    expect(await countNotionPages()).toEqual({ pages: 1200, rows: 300 })
  })

  it('lists the pages with unread blocks and their blocks', async () => {
    const rows = [{ title: 'Reveni', url: 'u', unreadBlocks: 1, blocks: [{ id: 'b1', url: 'u#b1', context: null }] }]
    queue.push(rows)

    expect(await listNotionPagesWithUnreadBlocks(20)).toEqual(rows)
    expect(calls[0].steps).toEqual({ limit: 20 })
  })
})
