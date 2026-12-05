import { describe, it, expect, vi, beforeEach } from 'vitest'
import { drizzle } from 'drizzle-orm/node-postgres'

let results = []
let executed = []

const recordingDb = drizzle({
  client: {
    query: async (query, params) => {
      executed.push({ text: query?.text ?? query, params: params ?? query?.values ?? [] })
      return { rows: results.shift() ?? [], fields: [] }
    },
  },
})

vi.mock('./index.js', () => ({ getDb: () => recordingDb }))

const { getWrappedYear } = await import('./wrapped.js')

const WINDOW = { from: '2031-03-03', to: '2031-06-27', timeZone: 'Europe/Lisbon' }

beforeEach(() => {
  results = []
  executed = []
})

describe('getWrappedYear', () => {
  it('returns the runs, rank, favourite channel and tool counts of the user', async () => {
    results = [
      [{ runs: 310, activeDays: 41, people: 60, ahead: 1 }],
      [{ channel: 'mcp', runs: 200 }],
      [
        { tool: 'query_database', calls: 2050 },
        { tool: 'describe_database_table', calls: 300 },
        { tool: 'search_code', calls: 1400 },
        { tool: 'get_file_contents', calls: 120 },
        { tool: 'zendesk_get_ticket', calls: 40 },
      ],
    ]

    expect(await getWrappedYear(7, WINDOW)).toEqual({
      runs: 310,
      activeDays: 41,
      people: 60,
      topPercent: 3,
      topChannel: { channel: 'mcp', runs: 200 },
      databaseQueries: 2050,
      codeSearches: 1400,
      persona: 'data',
    })
  })

  it('scopes every query to the user and the wrapped window', async () => {
    await getWrappedYear(7, WINDOW)

    expect(executed).toHaveLength(3)
    for (const query of executed) {
      expect(query.params).toEqual(expect.arrayContaining([7, '2031-03-03', '2031-06-27', 'Europe/Lisbon']))
      expect(query.text).toContain('::date + 1)::timestamp at time zone')
    }
  })

  it('never ranks below the top 1% for the busiest person', async () => {
    results = [[{ runs: 900, activeDays: 80, people: 400, ahead: 0 }], [], []]

    expect((await getWrappedYear(7, WINDOW)).topPercent).toBe(1)
  })

  it('picks the code persona when code tools were used the most', async () => {
    results = [
      [{ runs: 10, activeDays: 3, people: 5, ahead: 2 }],
      [{ channel: 'web', runs: 10 }],
      [
        { tool: 'query_database', calls: 4 },
        { tool: 'search_code', calls: 3 },
        { tool: 'get_file_contents', calls: 6 },
      ],
    ]

    const year = await getWrappedYear(7, WINDOW)

    expect(year.persona).toBe('code')
    expect(year.topPercent).toBe(60)
  })

  it('picks the tickets persona when Zendesk tools were used the most', async () => {
    results = [
      [{ runs: 4, activeDays: 2, people: 5, ahead: 0 }],
      [{ channel: 'schedule', runs: 4 }],
      [
        { tool: 'zendesk_get_ticket', calls: 9 },
        { tool: 'zendesk_post_internal_note', calls: 3 },
        { tool: 'search_code', calls: 2 },
      ],
    ]

    expect((await getWrappedYear(7, WINDOW)).persona).toBe('tickets')
  })

  it('returns an empty year when the user has no runs in the window', async () => {
    results = [[{ runs: 0, activeDays: 0, people: 60, ahead: 60 }], [], []]

    expect(await getWrappedYear(7, WINDOW)).toEqual({
      runs: 0,
      activeDays: 0,
      people: 60,
      topPercent: null,
      topChannel: null,
      databaseQueries: 0,
      codeSearches: 0,
      persona: 'explorer',
    })
  })
})
