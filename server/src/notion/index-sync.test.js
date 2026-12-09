import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn(async () => {}) }))
vi.mock('../db/app-config.js', () => ({ getConfigValue: vi.fn(), setConfigValue: vi.fn() }))
vi.mock('../db/notion-pages.js', () => ({
  countNotionPages: vi.fn(),
  deleteAllNotionPages: vi.fn(),
  deleteNotionPagesNotSeenSince: vi.fn(),
  getIndexedPages: vi.fn(),
  listNotionPagesWithUnreadBlocks: vi.fn(),
  markNotionPagesSeen: vi.fn(),
  upsertNotionPage: vi.fn(),
  searchIndexedNotionPages: vi.fn(),
}))
vi.mock('./client.js', () => ({
  getDataSourceTitle: vi.fn(),
  getPageMarkdown: vi.fn(),
  isBlockReadable: vi.fn(),
  listPagesByLastEdit: vi.fn(),
  searchPages: vi.fn(),
}))
vi.mock('./settings.js', () => ({ isNotionConfigured: vi.fn() }))

const { getConfigValue, setConfigValue } = await import('../db/app-config.js')
const {
  countNotionPages,
  deleteAllNotionPages,
  deleteNotionPagesNotSeenSince,
  getIndexedPages,
  listNotionPagesWithUnreadBlocks,
  markNotionPagesSeen,
  upsertNotionPage,
} = await import('../db/notion-pages.js')
const { getDataSourceTitle, getPageMarkdown, isBlockReadable, listPagesByLastEdit } = await import('./client.js')
const { isNotionConfigured } = await import('./settings.js')
const { syncNotionIndex, getNotionIndexStatus, resetNotionIndex, startNotionIndexSync, stopNotionIndexSync } =
  await import('./index-sync.js')

const NOW = new Date('2026-12-09T12:00:00.000Z')
const HOUR_MS = 60 * 60 * 1000

function listedPage(id, lastEditedTime, row = {}) {
  const url = `https://app.notion.com/p/${id}`

  return { id, title: `Página ${id}`, url, lastEditedTime, dataSourceId: null, propertiesText: '', ...row }
}

describe('syncNotionIndex', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    isNotionConfigured.mockResolvedValue(true)
    getConfigValue.mockResolvedValue(null)
    getIndexedPages.mockResolvedValue(new Map())
    getPageMarkdown.mockResolvedValue({ markdown: '# Política', truncated: false, unknownBlockIds: [] })
    isBlockReadable.mockResolvedValue(false)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('indexes every page on the first run, following the cursor, and records a full sweep', async () => {
    listPagesByLastEdit
      .mockResolvedValueOnce({ pages: [listedPage('a', '2026-12-09T11:00:00.000Z')], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ pages: [listedPage('b', '2025-01-01T00:00:00.000Z')], nextCursor: null })
    getPageMarkdown.mockResolvedValueOnce({ markdown: '# Política', truncated: false, unknownBlockIds: ['x', 'y'] })

    await syncNotionIndex()

    expect(listPagesByLastEdit).toHaveBeenNthCalledWith(1, null)
    expect(listPagesByLastEdit).toHaveBeenNthCalledWith(2, 'cursor-2')
    expect(upsertNotionPage).toHaveBeenCalledTimes(2)
    expect(upsertNotionPage).toHaveBeenCalledWith({
      id: 'a',
      title: 'Página a',
      url: 'https://app.notion.com/p/a',
      content: '# Política',
      lastEditedAt: new Date('2026-12-09T11:00:00.000Z'),
      unreadBlocks: 2,
      unreadBlockList: [
        { id: 'x', url: 'https://app.notion.com/p/a#x', section: null },
        { id: 'y', url: 'https://app.notion.com/p/a#y', section: null },
      ],
      seenAt: NOW,
      dataSourceId: null,
      databaseTitle: null,
      searchTitle: 'pagina a',
      searchContent: ' politica',
      searchDatabase: '',
    })
    expect(deleteNotionPagesNotSeenSince).toHaveBeenCalledWith(NOW)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {
      lastSyncAt: NOW.toISOString(),
      lastFullSyncAt: NOW.toISOString(),
      indexVersion: 3,
      lastError: null,
    })
  })

  it('sweeps every page again and deletes the unseen ones once a day has passed since the last sweep', async () => {
    const lastSyncAt = new Date(NOW.getTime() - HOUR_MS).toISOString()
    const lastFullSyncAt = new Date(NOW.getTime() - 24 * HOUR_MS).toISOString()
    getConfigValue.mockResolvedValue({ lastSyncAt, lastFullSyncAt, indexVersion: 3, lastError: null })
    listPagesByLastEdit
      .mockResolvedValueOnce({ pages: [listedPage('a', '2025-01-01T00:00:00.000Z')], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ pages: [listedPage('b', '2024-01-01T00:00:00.000Z')], nextCursor: null })
    deleteNotionPagesNotSeenSince.mockResolvedValueOnce(3)
    vi.spyOn(console, 'log').mockImplementation(() => {})

    await syncNotionIndex()

    expect(listPagesByLastEdit).toHaveBeenCalledTimes(2)
    expect(deleteNotionPagesNotSeenSince).toHaveBeenCalledTimes(1)
    expect(deleteNotionPagesNotSeenSince).toHaveBeenCalledWith(NOW)
    expect(console.log).toHaveBeenCalledWith('[notion-index] Sweep removed 3 page(s)')
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {
      lastSyncAt: NOW.toISOString(),
      lastFullSyncAt: NOW.toISOString(),
      indexVersion: 3,
      lastError: null,
    })
  })

  it('walks the whole sweep past a partial search result and leaves that result out', async () => {
    const partial = { id: 'partial', title: '', url: undefined, lastEditedTime: undefined, dataSourceId: null }
    listPagesByLastEdit
      .mockResolvedValueOnce({ pages: [listedPage('a', '2026-12-09T11:00:00.000Z'), partial], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ pages: [listedPage('b', '2025-01-01T00:00:00.000Z')], nextCursor: null })

    await syncNotionIndex()

    expect(listPagesByLastEdit).toHaveBeenCalledTimes(2)
    expect(getIndexedPages).toHaveBeenNthCalledWith(1, ['a'])
    expect(upsertNotionPage.mock.calls.map(([page]) => page.id)).toEqual(['a', 'b'])
  })

  it('skips a page Notion lists but no longer lets it read, without marking it as seen', async () => {
    const notFound = Object.assign(new Error('Notion API GET /pages/gone/markdown failed (404)'), { status: 404 })
    listPagesByLastEdit.mockResolvedValue({
      pages: [listedPage('gone', '2026-12-09T11:00:00.000Z'), listedPage('kept', '2026-12-08T11:00:00.000Z')],
      nextCursor: null,
    })
    getPageMarkdown.mockRejectedValueOnce(notFound)

    await syncNotionIndex()

    expect(upsertNotionPage).toHaveBeenCalledTimes(1)
    expect(upsertNotionPage).toHaveBeenCalledWith(expect.objectContaining({ id: 'kept' }))
    expect(markNotionPagesSeen).toHaveBeenCalledWith([], NOW)
    expect(console.error).toHaveBeenCalledWith('[notion-index] Skipped page gone:', notFound.message)
    expect(deleteNotionPagesNotSeenSince).toHaveBeenCalledWith(NOW)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', expect.objectContaining({ lastError: null }))
  })

  it('stops the run without deleting anything when a page read fails for any reason but not found', async () => {
    const badRequest = Object.assign(new Error('Notion API GET /pages/a/markdown failed (400)'), { status: 400 })
    listPagesByLastEdit.mockResolvedValue({ pages: [listedPage('a', '2026-12-09T11:00:00.000Z')], nextCursor: null })
    getPageMarkdown.mockRejectedValueOnce(badRequest)

    await syncNotionIndex()

    expect(deleteNotionPagesNotSeenSince).not.toHaveBeenCalled()
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', { lastError: badRequest.message })
  })

  it('stops an incremental run at the last refresh minus the overlap and keeps the pages it did not see', async () => {
    const lastSyncAt = new Date(NOW.getTime() - HOUR_MS).toISOString()
    getConfigValue.mockResolvedValue({ lastSyncAt, lastFullSyncAt: lastSyncAt, indexVersion: 3, lastError: null })
    listPagesByLastEdit.mockResolvedValue({
      pages: [listedPage('new', '2026-12-09T10:55:00.000Z'), listedPage('old', '2026-12-09T10:00:00.000Z')],
      nextCursor: 'cursor-2',
    })

    await syncNotionIndex()

    expect(listPagesByLastEdit).toHaveBeenCalledTimes(1)
    expect(upsertNotionPage).toHaveBeenCalledTimes(1)
    expect(upsertNotionPage).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }))
    expect(deleteNotionPagesNotSeenSince).not.toHaveBeenCalled()
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {
      lastSyncAt: NOW.toISOString(),
      lastFullSyncAt: lastSyncAt,
      indexVersion: 3,
      lastError: null,
    })
  })

  it('skips the pages whose last edit did not change but still marks them as seen', async () => {
    listPagesByLastEdit.mockResolvedValue({ pages: [listedPage('a', '2026-12-01T00:00:00.000Z')], nextCursor: null })
    getIndexedPages.mockResolvedValue(
      new Map([['a', { editedAt: Date.parse('2026-12-01T00:00:00.000Z'), unreadBlocks: 0 }]])
    )

    await syncNotionIndex()

    expect(getPageMarkdown).not.toHaveBeenCalled()
    expect(upsertNotionPage).not.toHaveBeenCalled()
    expect(markNotionPagesSeen).toHaveBeenCalledWith(['a'], NOW)
  })

  it('reads again the pages edited in the minute before the last refresh began, even with the same edit time', async () => {
    const lastSyncAt = '2026-12-09T11:45:00.000Z'
    const sameMinute = '2026-12-09T11:44:00.000Z'
    const settled = '2026-12-09T11:40:00.000Z'
    getConfigValue.mockResolvedValue({ lastSyncAt, lastFullSyncAt: lastSyncAt, indexVersion: 3, lastError: null })
    listPagesByLastEdit.mockResolvedValue({
      pages: [listedPage('same-minute', sameMinute), listedPage('settled', settled)],
      nextCursor: null,
    })
    getIndexedPages.mockResolvedValue(
      new Map([
        ['same-minute', { editedAt: Date.parse(sameMinute), unreadBlocks: 0 }],
        ['settled', { editedAt: Date.parse(settled), unreadBlocks: 0 }],
      ])
    )

    await syncNotionIndex()

    expect(upsertNotionPage).toHaveBeenCalledTimes(1)
    expect(upsertNotionPage).toHaveBeenCalledWith(expect.objectContaining({ id: 'same-minute' }))
    expect(markNotionPagesSeen).toHaveBeenCalledWith(['settled'], NOW)
  })

  it('reads again a page that still has unread blocks even if its last edit did not change', async () => {
    listPagesByLastEdit.mockResolvedValue({ pages: [listedPage('a', '2026-12-01T00:00:00.000Z')], nextCursor: null })
    getIndexedPages.mockResolvedValue(
      new Map([['a', { editedAt: Date.parse('2026-12-01T00:00:00.000Z'), unreadBlocks: 2 }]])
    )

    await syncNotionIndex()

    expect(getPageMarkdown).toHaveBeenCalledTimes(1)
    expect(getPageMarkdown).toHaveBeenCalledWith('a')
    expect(upsertNotionPage).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', unreadBlocks: 0 }))
  })

  it('keeps only the unknown blocks Notion does not let the integration read, with a link and the section above each', async () => {
    const markdown = [
      '# Goals',
      '<unknown url="https://www.notion.so/a#preview" />',
      '## Plans',
      '<unknown url="https://www.notion.so/a#private" />',
    ]
    listPagesByLastEdit.mockResolvedValue({ pages: [listedPage('a', NOW.toISOString())], nextCursor: null })
    getPageMarkdown.mockResolvedValue({
      markdown: markdown.join('\n'),
      truncated: false,
      unknownBlockIds: ['preview', 'private'],
    })
    isBlockReadable.mockImplementation(async id => id === 'preview')

    await syncNotionIndex()

    expect(isBlockReadable).toHaveBeenCalledTimes(2)
    expect(upsertNotionPage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'a',
        unreadBlocks: 1,
        unreadBlockList: [{ id: 'private', url: 'https://app.notion.com/p/a#private', section: 'Plans' }],
      })
    )
  })

  it('asks Notion about at most ten unknown blocks and keeps the ones it did not ask about as unread', async () => {
    const blockIds = Array.from({ length: 12 }, (_, index) => `block-${index}`)
    listPagesByLastEdit.mockResolvedValue({ pages: [listedPage('a', NOW.toISOString())], nextCursor: null })
    getPageMarkdown.mockResolvedValue({ markdown: '# Docs', truncated: false, unknownBlockIds: blockIds })
    isBlockReadable.mockImplementation(async id => id !== 'block-3')

    await syncNotionIndex()

    expect(isBlockReadable).toHaveBeenCalledTimes(10)
    expect(upsertNotionPage).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', unreadBlocks: 3 }))
    expect(upsertNotionPage.mock.calls[0][0].unreadBlockList.map(block => block.id)).toEqual([
      'block-3',
      'block-10',
      'block-11',
    ])
  })

  it('indexes database rows with their properties, their body and the name of their database, read once', async () => {
    const row = { dataSourceId: 'ds', propertiesText: 'Stage: Live' }
    listPagesByLastEdit.mockResolvedValue({
      pages: [listedPage('r1', NOW.toISOString(), row), listedPage('r2', NOW.toISOString(), row)],
      nextCursor: null,
    })
    getDataSourceTitle.mockResolvedValue('Merchants Onboarding')

    await syncNotionIndex()

    expect(getDataSourceTitle).toHaveBeenCalledTimes(1)
    expect(getDataSourceTitle).toHaveBeenCalledWith('ds')
    expect(upsertNotionPage).toHaveBeenCalledTimes(2)
    expect(upsertNotionPage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'r1',
        content: 'Stage: Live\n\n# Política',
        dataSourceId: 'ds',
        databaseTitle: 'Merchants Onboarding',
        searchContent: 'stage live politica',
        searchDatabase: 'merchants onboarding',
      })
    )
  })

  it('reads again an unchanged row whose database name changed, and skips one whose name is the same', async () => {
    const editedAt = '2026-12-01T00:00:00.000Z'
    listPagesByLastEdit.mockResolvedValue({
      pages: [
        listedPage('renamed', editedAt, { dataSourceId: 'ds-renamed', propertiesText: '' }),
        listedPage('same', editedAt, { dataSourceId: 'ds-same', propertiesText: '' }),
      ],
      nextCursor: null,
    })
    getIndexedPages.mockResolvedValue(
      new Map([
        ['renamed', { editedAt: Date.parse(editedAt), unreadBlocks: 0, databaseTitle: '' }],
        ['same', { editedAt: Date.parse(editedAt), unreadBlocks: 0, databaseTitle: 'Clients' }],
      ])
    )
    getDataSourceTitle.mockImplementation(async id => (id === 'ds-renamed' ? 'Merchants' : 'Clients'))

    await syncNotionIndex()

    expect(getDataSourceTitle).toHaveBeenCalledTimes(2)
    expect(upsertNotionPage).toHaveBeenCalledTimes(1)
    expect(upsertNotionPage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'renamed', databaseTitle: 'Merchants', searchDatabase: 'merchants' })
    )
    expect(markNotionPagesSeen).toHaveBeenCalledWith(['same'], NOW)
  })

  it.each([403, 404])('indexes a row whose database it cannot read (%i), without its name', async status => {
    const notFound = Object.assign(new Error(`Notion API GET /data_sources/ds failed (${status})`), { status })
    listPagesByLastEdit.mockResolvedValue({
      pages: [listedPage('r1', NOW.toISOString(), { dataSourceId: 'ds', propertiesText: 'Stage: Live' })],
      nextCursor: null,
    })
    getDataSourceTitle.mockRejectedValue(notFound)

    await syncNotionIndex()

    expect(upsertNotionPage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r1', dataSourceId: 'ds', databaseTitle: '', searchDatabase: '' })
    )
  })

  it('stops the run without deleting anything when reading the database of a row fails for any reason but not found', async () => {
    const serverError = Object.assign(new Error('Notion API GET /data_sources/ds failed (500)'), { status: 500 })
    listPagesByLastEdit.mockResolvedValue({
      pages: [listedPage('r1', NOW.toISOString(), { dataSourceId: 'ds', propertiesText: '' })],
      nextCursor: null,
    })
    getDataSourceTitle.mockRejectedValue(serverError)

    await syncNotionIndex()

    expect(upsertNotionPage).not.toHaveBeenCalled()
    expect(deleteNotionPagesNotSeenSince).not.toHaveBeenCalled()
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', { lastError: serverError.message })
  })

  it('sweeps every page on the first run of a new index version, though the last sweep is recent', async () => {
    const lastSyncAt = new Date(NOW.getTime() - HOUR_MS).toISOString()
    getConfigValue.mockResolvedValue({ lastSyncAt, lastFullSyncAt: lastSyncAt, lastError: null })
    listPagesByLastEdit
      .mockResolvedValueOnce({ pages: [listedPage('a', '2024-01-01T00:00:00.000Z')], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ pages: [], nextCursor: null })

    await syncNotionIndex()

    expect(listPagesByLastEdit).toHaveBeenCalledTimes(2)
    expect(upsertNotionPage).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
    expect(deleteNotionPagesNotSeenSince).toHaveBeenCalledWith(NOW)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {
      lastSyncAt: NOW.toISOString(),
      lastFullSyncAt: NOW.toISOString(),
      indexVersion: 3,
      lastError: null,
    })
  })

  it('stores the error and keeps the last refresh when a run fails', async () => {
    const lastSyncAt = new Date(NOW.getTime() - HOUR_MS).toISOString()
    getConfigValue.mockResolvedValue({ lastSyncAt, lastFullSyncAt: lastSyncAt, indexVersion: 3, lastError: null })
    listPagesByLastEdit.mockRejectedValue(new Error('Notion API POST /search failed (401)'))

    await syncNotionIndex()

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {
      lastSyncAt,
      lastFullSyncAt: lastSyncAt,
      indexVersion: 3,
      lastError: 'Notion API POST /search failed (401)',
    })
  })

  it('stores and logs the database reason, never the failing query with the page content', async () => {
    const queryError = new Error('Failed query: insert into "notion_pages" params: a,secret page content')
    queryError.cause = new Error('value too long for type character varying')
    listPagesByLastEdit.mockResolvedValueOnce({ pages: [listedPage('a', NOW.toISOString())], nextCursor: null })
    upsertNotionPage.mockRejectedValueOnce(queryError)

    await syncNotionIndex()

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {
      lastError: 'value too long for type character varying',
    })
    expect(console.error).toHaveBeenCalledWith(
      '[notion-index] Sync failed:',
      'value too long for type character varying'
    )
    expect(JSON.stringify(console.error.mock.calls)).not.toContain('secret page content')
  })

  it('logs when even the error cannot be stored', async () => {
    listPagesByLastEdit.mockRejectedValue(new Error('Notion is down'))
    setConfigValue.mockRejectedValue(new Error('db down'))

    await syncNotionIndex()

    expect(console.error).toHaveBeenCalledWith('[notion-index] Failed to store the error:', 'db down')
  })

  it('does nothing while Notion is not configured', async () => {
    isNotionConfigured.mockResolvedValue(false)

    await syncNotionIndex()

    expect(listPagesByLastEdit).not.toHaveBeenCalled()
    expect(setConfigValue).not.toHaveBeenCalled()
  })

  it('does not start a second run while one is going', async () => {
    let finishListing
    listPagesByLastEdit.mockReturnValue(
      new Promise(resolve => {
        finishListing = () => resolve({ pages: [], nextCursor: null })
      })
    )

    const first = syncNotionIndex()
    await syncNotionIndex()
    await vi.waitFor(() => expect(listPagesByLastEdit).toHaveBeenCalledTimes(1))
    finishListing()
    await first

    expect(listPagesByLastEdit).toHaveBeenCalledTimes(1)
  })
})

describe('getNotionIndexStatus', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reports the page and row counts, the last refresh, the last error and the pages with unread blocks', async () => {
    const unread = [{ title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 2 }]
    getConfigValue.mockResolvedValue({
      lastSyncAt: NOW.toISOString(),
      lastFullSyncAt: NOW.toISOString(),
      lastError: 'x',
    })
    countNotionPages.mockResolvedValue({ pages: 1200, rows: 300 })
    listNotionPagesWithUnreadBlocks.mockResolvedValue(unread)

    expect(await getNotionIndexStatus()).toEqual({
      pages: 1200,
      rows: 300,
      syncing: false,
      lastSyncAt: NOW.toISOString(),
      lastError: 'x',
      unread,
    })
    expect(listNotionPagesWithUnreadBlocks).toHaveBeenCalledWith(20)
  })

  it('reports no refresh and no error, and that it is indexing, during the first run', async () => {
    let finishListing
    getConfigValue.mockResolvedValue(null)
    isNotionConfigured.mockResolvedValue(true)
    countNotionPages.mockResolvedValue({ pages: 0, rows: 0 })
    listNotionPagesWithUnreadBlocks.mockResolvedValue([])
    listPagesByLastEdit.mockReturnValue(
      new Promise(resolve => {
        finishListing = () => resolve({ pages: [], nextCursor: null })
      })
    )

    const run = syncNotionIndex()
    await vi.waitFor(() => expect(listPagesByLastEdit).toHaveBeenCalledTimes(1))
    const status = await getNotionIndexStatus()
    finishListing()
    await run

    expect(status).toEqual({ pages: 0, rows: 0, syncing: true, lastSyncAt: null, lastError: null, unread: [] })
  })
})

describe('resetNotionIndex', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setConfigValue.mockResolvedValue()
  })

  it('forgets the refresh state so the next run sweeps every page, keeping the indexed pages', async () => {
    await resetNotionIndex({ purge: false })

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {})
    expect(deleteAllNotionPages).not.toHaveBeenCalled()
  })

  it('empties the index and its state when purging', async () => {
    await resetNotionIndex({ purge: true })

    expect(deleteAllNotionPages).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('notion_index_state', {})
  })
})

describe('startNotionIndexSync', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    isNotionConfigured.mockResolvedValue(false)
  })

  afterEach(() => {
    stopNotionIndexSync()
    vi.useRealTimers()
  })

  it('syncs once on start and then every 15 minutes', async () => {
    startNotionIndexSync()
    await vi.advanceTimersByTimeAsync(0)
    expect(isNotionConfigured).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(15 * 60 * 1000)
    expect(isNotionConfigured).toHaveBeenCalledTimes(2)
  })

  it('starts only one interval however often it is started', () => {
    expect(startNotionIndexSync()).toBe(startNotionIndexSync())
  })

  it('stops syncing once stopped, and tolerates being stopped twice', async () => {
    startNotionIndexSync()
    stopNotionIndexSync()
    stopNotionIndexSync()

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)

    expect(isNotionConfigured).toHaveBeenCalledTimes(1)
  })
})
