import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../zendesk/client.js', () => ({
  getLatestComment: vi.fn(),
  getCommentsSince: vi.fn(),
  getTicket: vi.fn(),
  listViewTickets: vi.fn(),
  searchTickets: vi.fn(),
  ticketLink: vi.fn(),
}))

const { getLatestComment, getCommentsSince, getTicket, listViewTickets, searchTickets, ticketLink } =
  await import('../zendesk/client.js')
const { describeItem, findCandidates, findCustomerMessages, linkRef, readItem, recheckCandidate } =
  await import('./zendesk-input.js')

const SINCE = new Date('2026-12-15T08:00:00Z')
const BUDGET = 30_000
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
  it('keeps the tickets whose latest comment is a new public message from the customer, without reading them', async () => {
    listViewTickets.mockResolvedValue({ tickets: [summary(101), summary(102), summary(103)], nextCursor: null })
    getLatestComment.mockImplementation(async (_, id) => {
      if (id === 101) return comment(2)
      if (id === 102) return comment(4, { role: 'agent', isPublic: false })
      return comment(6, { role: 'agent' })
    })

    const found = await findCandidates(7, SETTINGS, { since: SINCE })

    expect(found).toEqual({
      candidates: [{ key: 'zendesk:101:2', ref: '101' }],
      notices: [],
      isTruncated: false,
      uncheckedSince: null,
    })
    expect(getLatestComment).toHaveBeenCalledTimes(3)
    expect(getTicket).not.toHaveBeenCalled()
  })

  it('finds every new message of the customer, oldest first, even when a note or a reply came after it, for a flow', async () => {
    listViewTickets.mockResolvedValue({ tickets: [summary(101), summary(102), summary(103)], nextCursor: null })
    getCommentsSince.mockImplementation(async (_, id) => {
      if (id === 101) return [comment(5, { role: 'agent', isPublic: false }), comment(4), comment(3)]
      if (id === 102) return []
      return [comment(9, { role: 'agent' })]
    })

    const found = await findCustomerMessages(7, SETTINGS, { since: SINCE })

    expect(found).toEqual({
      candidates: [
        { key: 'zendesk:101:3', ref: '101' },
        { key: 'zendesk:101:4', ref: '101' },
      ],
      notices: [],
      isTruncated: false,
      uncheckedSince: null,
    })
    expect(getCommentsSince.mock.calls).toEqual([
      [7, 101, SINCE],
      [7, 102, SINCE],
      [7, 103, SINCE],
    ])
    expect(getLatestComment).not.toHaveBeenCalled()
  })

  it('leaves out a customer message older than the window and a ticket without comments', async () => {
    listViewTickets.mockResolvedValue({ tickets: [summary(101), summary(102)], nextCursor: null })
    getLatestComment.mockImplementation(async (_, id) =>
      id === 101 ? comment(2, { at: '2026-12-15T07:59:00Z' }) : null
    )

    const found = await findCandidates(7, SETTINGS, { since: SINCE })

    expect(found.candidates).toEqual([])
  })

  it('only checks the tickets in the picked statuses updated inside the window, once each', async () => {
    listViewTickets.mockResolvedValue({
      tickets: [
        summary(101),
        summary(102, { status: 'solved' }),
        summary(103, { updatedAt: '2026-12-15T07:00:00Z' }),
        summary(101),
      ],
      nextCursor: null,
    })
    getLatestComment.mockResolvedValue(comment(2))

    await findCandidates(7, { ...SETTINGS, views: [VIEW, { id: '360002', title: 'Repesca' }] }, { since: SINCE })

    expect(listViewTickets).toHaveBeenCalledTimes(2)
    expect(listViewTickets).toHaveBeenCalledWith(7, '360002', null)
    expect(getLatestComment).toHaveBeenCalledTimes(1)
    expect(getLatestComment).toHaveBeenCalledWith(7, 101)
  })

  it('stops paging a long view and says only part of it was checked', async () => {
    listViewTickets.mockResolvedValue({ tickets: [], nextCursor: 'next' })

    const found = await findCandidates(7, SETTINGS, { since: SINCE })

    expect(listViewTickets).toHaveBeenCalledTimes(10)
    expect(listViewTickets).toHaveBeenNthCalledWith(1, 7, '360001', null)
    expect(listViewTickets).toHaveBeenLastCalledWith(7, '360001', 'next')
    expect(found.isTruncated).toBe(true)
    expect(found.notices).toEqual([
      'The view "[Legal] Tickets sin resolver" holds more than 1000 tickets: only the first 1000 Zendesk lists were checked, and this input skips the rest. Narrow the view so it holds fewer tickets.',
    ])
  })

  it('fails with the view name when a view cannot be read', async () => {
    listViewTickets.mockRejectedValue(new Error('Zendesk answered 403.'))

    await expect(findCandidates(7, SETTINGS, { since: SINCE })).rejects.toThrow(
      'Could not read the Zendesk view "[Legal] Tickets sin resolver": Zendesk answered 403.'
    )
  })

  it('keeps the window open from its start when a ticket could not be checked, so no message before its last update is missed', async () => {
    listViewTickets.mockResolvedValue({
      tickets: [
        summary(101),
        summary(102, { updatedAt: '2026-12-15T08:20:00Z' }),
        summary(103, { updatedAt: '2026-12-15T08:10:00Z' }),
      ],
      nextCursor: null,
    })
    getLatestComment.mockImplementation(async (_, id) => {
      if (id === 101) return comment(2)
      throw new Error('Zendesk answered 429.')
    })

    const found = await findCandidates(7, SETTINGS, { since: SINCE })

    expect(found.candidates).toEqual([{ key: 'zendesk:101:2', ref: '101' }])
    expect(found.uncheckedSince).toEqual(SINCE)
    expect(found.notices).toEqual(['2 tickets could not be checked: the next run checks them again.'])
  })

  it('rechecks a pending item while the customer message is still the latest comment', async () => {
    getLatestComment.mockResolvedValue(comment(2))

    expect(await recheckCandidate(7, { itemKey: 'zendesk:101:2', ref: '101' })).toEqual({
      key: 'zendesk:101:2',
      ref: '101',
    })
    expect(getLatestComment).toHaveBeenCalledWith(7, '101')
  })

  it('drops a pending item once somebody wrote after the customer', async () => {
    getLatestComment.mockResolvedValueOnce(comment(3, { role: 'agent', isPublic: false }))
    getLatestComment.mockResolvedValueOnce(comment(4))

    expect(await recheckCandidate(7, { itemKey: 'zendesk:101:2', ref: '101' })).toBeNull()
    expect(await recheckCandidate(7, { itemKey: 'zendesk:101:2', ref: '101' })).toBeNull()
  })

  it('reads the whole ticket of a picked candidate', async () => {
    getTicket.mockResolvedValue(ticket(101, [comment(1), comment(2)], { subject: '' }))

    expect(await readItem(7, { key: 'zendesk:101:2', ref: '101' })).toEqual({
      key: 'zendesk:101:2',
      ref: '101',
      label: '#101 · No subject',
      url: 'https://acme.zendesk.com/agent/tickets/101',
      data: expect.objectContaining({ id: 101 }),
    })
    expect(getTicket).toHaveBeenCalledWith(7, '101')
  })

  it('describes the ticket with its newest comments first', async () => {
    const item = { data: ticket(101, [comment(1, { body: 'first' }), comment(2, { body: 'second' })]) }

    const described = JSON.parse(await describeItem(item, { userId: 7, settings: SETTINGS, budget: BUDGET }))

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

    const described = JSON.parse(
      await describeItem({ data: ticket(101, [comment(1)]) }, { userId: 7, settings, budget: BUDGET })
    )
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

    const described = JSON.parse(
      await describeItem({ data: ticket(101, [comment(1)]) }, { userId: 7, settings, budget: BUDGET })
    )

    expect(described.otherTicketsOfThisCustomer).toBe('The other tickets of this customer could not be loaded.')
  })

  it('adds no other tickets when the requester has no email', async () => {
    const settings = { ...SETTINGS, includeOtherTickets: true }
    const item = { data: ticket(101, [comment(1)], { requester: null }) }

    const described = JSON.parse(await describeItem(item, { userId: 7, settings, budget: BUDGET }))

    expect(described.otherTicketsOfThisCustomer).toEqual([])
    expect(searchTickets).not.toHaveBeenCalled()
  })

  it('says the other tickets were left out when a run with many items has too little room for them', async () => {
    const settings = { ...SETTINGS, includeOtherTickets: true }

    const described = JSON.parse(
      await describeItem({ data: ticket(101, [comment(1)]) }, { userId: 7, settings, budget: 1_500 })
    )

    expect(described.otherTicketsOfThisCustomer).toBe(
      'Left out: this run handles many tickets at once, so there was no room for the other tickets of this customer.'
    )
    expect(searchTickets).not.toHaveBeenCalled()
  })
})

describe('linkRef', () => {
  it('links a ticket to where its agents open it', async () => {
    ticketLink.mockResolvedValue('https://acme.zendesk.com/agent/tickets/101')

    expect(await linkRef(7, '101')).toBe('https://acme.zendesk.com/agent/tickets/101')
    expect(ticketLink).toHaveBeenCalledTimes(1)
    expect(ticketLink).toHaveBeenCalledWith(7, '101')
  })
})
