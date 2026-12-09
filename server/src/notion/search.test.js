import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/notion-pages.js', () => ({ searchIndexedNotionPages: vi.fn() }))
vi.mock('./client.js', () => ({ searchPages: vi.fn() }))

const { searchIndexedNotionPages } = await import('../db/notion-pages.js')
const { searchPages } = await import('./client.js')
const { foldIndexText, searchNotion } = await import('./search.js')

const EDITED_AT = new Date('2026-12-01T10:00:00.000Z')

function indexedPage(id, content) {
  return { id, title: `Page ${id}`, url: `https://app.notion.com/p/${id}`, content, lastEditedAt: EDITED_AT }
}

describe('foldIndexText', () => {
  it('splits ids, hosts, emails and dates into the same words a query is split into', () => {
    expect(foldIndexText('sc-28606 merchants.reveni.dev foo@bar.com 2026-12-09')).toBe(
      'sc 28606 merchants reveni dev foo bar com 2026 12 09'
    )
  })
})

describe('searchNotion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    searchIndexedNotionPages.mockResolvedValue([])
    searchPages.mockResolvedValue({ results: [], truncated: false, nextCursor: null })
  })

  it('searches the index for every folded word as a prefix and cuts a snippet around the first match', async () => {
    const content = `${'intro '.repeat(40)}Las devoluciones fuera de plazo se rechazan salvo excepción.`
    searchIndexedNotionPages.mockResolvedValue([indexedPage('a', content)])

    const result = await searchNotion('¿Devolución fuera de plazo? a')

    expect(searchIndexedNotionPages).toHaveBeenCalledTimes(1)
    expect(searchIndexedNotionPages).toHaveBeenCalledWith('devolucion:* & fuera:* & de:* & plazo:*', {
      offset: 0,
      limit: 21,
    })
    expect(result.results).toEqual([
      {
        id: 'a',
        title: 'Page a',
        url: 'https://app.notion.com/p/a',
        type: 'page',
        lastEditedTime: EDITED_AT.toISOString(),
        snippet: expect.stringMatching(/ Las devoluciones fuera de plazo se rechazan salvo excepción\.$/),
      },
    ])
    expect(result.results[0].snippet.length).toBeLessThan(content.length)
  })

  it('cuts the snippet from the start when the words only match the title', async () => {
    searchIndexedNotionPages.mockResolvedValue([indexedPage('a', 'Intro\n\nOnboarding steps for new merchants.')])

    const result = await searchNotion('handbook')

    expect(result.results[0].snippet).toBe('Intro Onboarding steps for new merchants.')
  })

  it('marks a database row and names its database', async () => {
    const row = { ...indexedPage('r', 'Stage: Live'), dataSourceId: 'ds', databaseTitle: 'Merchants' }
    searchIndexedNotionPages.mockResolvedValue([row, indexedPage('a', 'Live chat')])

    const result = await searchNotion('live')

    expect(result.results[0]).toMatchObject({ id: 'r', type: 'row', database: { id: 'ds', title: 'Merchants' } })
    expect(result.results[1].type).toBe('page')
    expect(result.results[1]).not.toHaveProperty('database')
  })

  it('adds the title matches the index did not return, such as databases', async () => {
    const database = { id: 'db', title: 'Merchants Database', url: 'https://app.notion.com/p/db', type: 'database' }
    const duplicate = { id: 'a', title: 'Page a', url: 'https://app.notion.com/p/a', type: 'page' }
    searchIndexedNotionPages.mockResolvedValue([indexedPage('a', 'Merchants onboarding')])
    searchPages.mockResolvedValue({ results: [duplicate, database], truncated: false, nextCursor: null })

    const result = await searchNotion('merchants')

    expect(searchPages).toHaveBeenCalledWith('merchants')
    expect(result.results.map(match => match.id)).toEqual(['a', 'db'])
  })

  it('still returns the index matches when the live title search fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    searchIndexedNotionPages.mockResolvedValue([indexedPage('a', 'Merchants onboarding')])
    searchPages.mockRejectedValue(new Error('Notion API POST /search failed (429)'))

    const result = await searchNotion('merchants')

    expect(result.results.map(match => match.id)).toEqual(['a'])
    expect(console.error).toHaveBeenCalledWith(
      '[notion-search] Title search failed:',
      'Notion API POST /search failed (429)'
    )
  })

  it('fails when the live title search fails and the index has no match', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    searchPages.mockRejectedValue(new Error('Notion API POST /search failed (429)'))

    await expect(searchNotion('merchants')).rejects.toThrow('Notion API POST /search failed (429)')
  })

  it('reports more matches and reads on from a cursor without repeating the title search', async () => {
    const rows = Array.from({ length: 21 }, (_, index) => indexedPage(`p${index}`, 'refund policy'))
    searchIndexedNotionPages.mockResolvedValue(rows)

    const result = await searchNotion('refund', '20')

    expect(searchIndexedNotionPages).toHaveBeenCalledWith('refund:*', { offset: 20, limit: 21 })
    expect(searchPages).not.toHaveBeenCalled()
    expect(result.results).toHaveLength(20)
    expect(result.truncated).toBe(true)
    expect(result.nextCursor).toBe('40')
  })

  it('starts from the first match when the cursor is not one of its own, such as an old Notion cursor', async () => {
    await searchNotion('refund', '27679c1d-6a4b-4c6e-9d2f-1b2c3d4e5f60')

    expect(searchIndexedNotionPages).toHaveBeenCalledWith('refund:*', { offset: 0, limit: 21 })
    expect(searchPages).toHaveBeenCalledWith('refund')
  })

  it('only searches titles when the query holds no word to look for', async () => {
    await searchNotion('?!')

    expect(searchIndexedNotionPages).not.toHaveBeenCalled()
    expect(searchPages).toHaveBeenCalledWith('?!')
  })
})
