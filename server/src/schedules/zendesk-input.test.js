import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../zendesk/client.js', () => ({ getTicket: vi.fn(), listViewTickets: vi.fn(), searchTickets: vi.fn() }))

const { getTicket, listViewTickets, searchTickets } = await import('../zendesk/client.js')
const { describeItem, findItems, recheckItem } = await import('./zendesk-input.js')

const SINCE = new Date('2026-12-15T08:00:00Z')
const VIEW = { id: '360001', title: '[Legal] Tickets sin resolver' }
const SETTINGS = {
  source: 'zendesk',
  mode: 'each',
  views: [VIEW],
  statuses: ['new', 'open'],
  includeOtherTickets: false,
}

function comment(id, { role = 'end-user', isPublic = true, at = '2026-12-15T08:30:00Z', body = 'Hello' } = {}) {
  return { id, author: role === 'end-user' ? 'Ana' : 'Agent', authorRole: role, public: isPublic, createdAt: at, body }
}

function ticket(id, comments, extra = {}) {
  return {
    id,
    url: `https://acme.zendesk.com/agent/tickets/${id}`,
    subject: `Ticket ${id}`,
    status: 'open',
    requester: { name: 'Ana', email: 'ana@example.com' },
    comments,
    ...extra,
  }
}

function summary(id, { status = 'open', updatedAt = '2026-12-15T08:40:00Z' } = {}) {
  return { id, status, updatedAt }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('zendesk input', () => {
  it('keeps the tickets whose last message is a new public message from the customer', async () => {
    listViewTickets.mockResolvedValue({ tickets: [summary(101), summary(102), summary(103)], nextCursor: null })
    getTicket.mockImplementation(async (_, id) => {
      if (id === '101') return ticket(101, [comment(1, { at: '2026-12-14T10:00:00Z' }), comment(2)])
      if (id === '102') return ticket(102, [comment(3), comment(4, { role: 'agent', isPublic: false })])
      return ticket(103, [comment(5), comment(6, { role: 'agent' })])
    })

    const { items, notices } = await findItems(7, SETTINGS, { since: SINCE })

    expect(items).toEqual([
      {
        key: 'zendesk:101:2',
        ref: '101',
        label: '#101 · Ticket 101',
        url: 'https://acme.zendesk.com/agent/tickets/101',
        data: expect.objectContaining({ id: 101 }),
      },
    ])
    expect(notices).toEqual([])
    expect(listViewTickets).toHaveBeenCalledWith(7, '360001', null)
  })

  it('leaves out a customer message older than the window', async () => {
    listViewTickets.mockResolvedValue({ tickets: [summary(101)], nextCursor: null })
    getTicket.mockResolvedValue(ticket(101, [comment(1, { at: '2026-12-15T07:59:00Z' })]))

    const { items } = await findItems(7, SETTINGS, { since: SINCE })

    expect(items).toEqual([])
  })

  it('only reads the tickets in the picked statuses updated inside the window, once each', async () => {
    listViewTickets
      .mockResolvedValueOnce({
        tickets: [
          summary(101),
          summary(102, { status: 'pending' }),
          summary(103, { updatedAt: '2026-12-15T07:00:00Z' }),
        ],
        nextCursor: 'next',
      })
      .mockResolvedValueOnce({ tickets: [summary(101), summary(104, { status: 'new' })], nextCursor: null })
    getTicket.mockImplementation(async (_, id) => ticket(Number(id), [comment(Number(id) * 10)]))

    const { items } = await findItems(7, SETTINGS, { since: SINCE })

    expect(items.map(item => item.key)).toEqual(['zendesk:101:1010', 'zendesk:104:1040'])
    expect(listViewTickets).toHaveBeenNthCalledWith(2, 7, '360001', 'next')
    expect(getTicket).toHaveBeenCalledTimes(2)
  })

  it('stops paging a long view and says only part of it was checked', async () => {
    listViewTickets.mockResolvedValue({ tickets: [], nextCursor: 'more' })

    const { notices } = await findItems(7, SETTINGS, { since: SINCE })

    expect(listViewTickets).toHaveBeenCalledTimes(10)
    expect(notices).toEqual([
      'The view "[Legal] Tickets sin resolver" holds more than 1000 tickets: only the first 1000 were checked.',
    ])
  })

  it('fails with the view name when a view cannot be read', async () => {
    listViewTickets.mockRejectedValue(new Error('Zendesk API /views/360001/tickets.json failed (404): Not found'))

    await expect(findItems(7, SETTINGS, { since: SINCE })).rejects.toThrow(
      'Could not read the Zendesk view "[Legal] Tickets sin resolver": Zendesk API /views/360001/tickets.json failed (404): Not found'
    )
  })

  it('skips a ticket that cannot be read and keeps the rest', async () => {
    listViewTickets.mockResolvedValue({ tickets: [summary(101), summary(102)], nextCursor: null })
    getTicket.mockImplementation(async (_, id) => {
      if (id === '101') throw new Error('Zendesk refused the request')
      return ticket(102, [comment(20)])
    })

    const { items } = await findItems(7, SETTINGS, { since: SINCE })

    expect(items.map(item => item.key)).toEqual(['zendesk:102:20'])
    expect(console.error).toHaveBeenCalledWith(
      '[schedules] Failed to read Zendesk ticket 101 for an input:',
      'Zendesk refused the request'
    )
  })

  it('rechecks a pending item while the customer message is still the last one', async () => {
    getTicket.mockResolvedValue(ticket(101, [comment(1), comment(2, { at: '2026-12-01T00:00:00Z' })]))

    expect((await recheckItem(7, { itemKey: 'zendesk:101:2', ref: '101' })).key).toBe('zendesk:101:2')
    expect(await recheckItem(7, { itemKey: 'zendesk:101:1', ref: '101' })).toBeNull()
  })

  it('drops a pending item once somebody answered it', async () => {
    getTicket.mockResolvedValue(ticket(101, [comment(1), comment(2, { role: 'agent' })]))

    expect(await recheckItem(7, { itemKey: 'zendesk:101:1', ref: '101' })).toBeNull()
  })

  it('describes the ticket with its newest comments first', async () => {
    const item = { data: ticket(101, [comment(1, { body: 'first' }), comment(2, { body: 'second' })]) }

    const described = JSON.parse(await describeItem(item, { userId: 7, settings: SETTINGS }))

    expect(described.ticket.commentsNewestFirst.map(entry => entry.body)).toEqual(['second', 'first'])
    expect(described.ticket).not.toHaveProperty('comments')
    expect(described).not.toHaveProperty('otherTicketsOfThisCustomer')
    expect(searchTickets).not.toHaveBeenCalled()
  })

  it('adds the five latest other tickets of the customer with only their public messages', async () => {
    searchTickets.mockResolvedValue({ tickets: [101, 201, 202, 203, 204, 205, 206].map(id => ({ id })) })
    getTicket.mockImplementation(async (_, id) => {
      return ticket(Number(id), [
        comment(1, { body: 'customer question' }),
        comment(2, { role: 'agent', isPublic: false, body: 'internal note' }),
        comment(3, { role: 'agent', body: 'x'.repeat(5_000) }),
      ])
    })
    const settings = { ...SETTINGS, includeOtherTickets: true }

    const described = JSON.parse(await describeItem({ data: ticket(101, [comment(1)]) }, { userId: 7, settings }))
    const others = described.otherTicketsOfThisCustomer

    expect(searchTickets).toHaveBeenCalledWith(7, 'requester:ana@example.com order_by:updated_at sort:desc')
    expect(others.map(other => other.id)).toEqual([201, 202, 203, 204, 205])
    expect(others[0].publicMessagesNewestFirst).toEqual([
      { author: 'Agent', authorRole: 'agent', createdAt: '2026-12-15T08:30:00Z', body: 'x'.repeat(3_000) },
    ])
  })

  it('says when the other tickets could not be loaded', async () => {
    searchTickets.mockRejectedValue(new Error('timeout'))
    const settings = { ...SETTINGS, includeOtherTickets: true }

    const described = JSON.parse(await describeItem({ data: ticket(101, [comment(1)]) }, { userId: 7, settings }))

    expect(described.otherTicketsOfThisCustomer).toBe('The other tickets of this customer could not be loaded.')
  })

  it('adds no other tickets when the requester has no email', async () => {
    const settings = { ...SETTINGS, includeOtherTickets: true }
    const item = { data: ticket(101, [comment(1)], { requester: null }) }

    const described = JSON.parse(await describeItem(item, { userId: 7, settings }))

    expect(described.otherTicketsOfThisCustomer).toEqual([])
    expect(searchTickets).not.toHaveBeenCalled()
  })
})
