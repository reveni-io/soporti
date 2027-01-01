import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FLOW_EACH_MESSAGE_MODE, FLOW_TICKET_MODE } from '../constants.js'

vi.mock('../zendesk/client.js', () => ({ findComment: vi.fn(), getNewestComments: vi.fn(), getTicket: vi.fn() }))
vi.mock('../schedules/zendesk-input.js', async importOriginal => {
  const actual = await importOriginal()

  return { ...actual, findCustomerMessages: vi.fn() }
})

const { findComment, getNewestComments, getTicket } = await import('../zendesk/client.js')
const { findCustomerMessages } = await import('../schedules/zendesk-input.js')
const { findTicketItems, readTicketTrigger } = await import('./zendesk-trigger.js')

const OPEN_STATUSES = ['new', 'open', 'pending', 'hold']

beforeEach(() => {
  vi.clearAllMocks()
})

describe('readTicketTrigger', () => {
  it('takes the last message the customer wrote', async () => {
    const ticket = {
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: { name: 'Marta', email: 'marta@example.com' },
    }

    getTicket.mockResolvedValue({
      ...ticket,
      comments: [
        { public: true, authorRole: 'end-user', body: 'The box was open.' },
        { public: true, authorRole: 'agent', body: 'Sorry, checking.' },
        { public: true, authorRole: 'end-user', body: 'I need them on Friday.' },
        { public: false, authorRole: 'agent', body: 'Internal: carrier issue.' },
      ],
    })

    expect(await readTicketTrigger(7, '48213')).toEqual({
      id: '48213',
      url: ticket.url,
      subject: ticket.subject,
      customer: 'Marta',
      body: 'I need them on Friday.',
    })
    expect(getTicket).toHaveBeenCalledTimes(1)
    expect(getTicket).toHaveBeenCalledWith(7, '48213')
  })

  it('reads the message an item names, so each message of the customer starts its own run', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: { name: 'Marta', email: 'marta@example.com' },
      comments: [
        { id: 901, public: true, authorRole: 'end-user', body: 'The box was open.' },
        { id: 902, public: true, authorRole: 'end-user', body: 'I need them on Friday.' },
      ],
    })

    expect(await readTicketTrigger(7, '48213', '901')).toMatchObject({ body: 'The box was open.' })
  })

  it('refuses to read another message when the one an item names is gone', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: { name: 'Marta', email: 'marta@example.com' },
      comments: [{ id: 902, public: true, authorRole: 'end-user', body: 'I need them on Friday.' }],
    })

    await expect(readTicketTrigger(7, '48213', '901')).rejects.toThrow(
      'Message 901 is no longer among the comments of ticket 48213.'
    )
    expect(findComment).not.toHaveBeenCalled()
  })

  it('finds the message an item names among the newest comments of a ticket too long to read in order', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: { name: 'Marta', email: 'marta@example.com' },
      comments: [{ id: 1, public: true, authorRole: 'end-user', body: 'The box was open.' }],
      notice: 'Only the first 500 comments are included.',
    })
    getNewestComments.mockResolvedValue([
      { id: 903, public: true, authorRole: 'end-user', body: 'Where is my refund?' },
      { id: 902, public: true, authorRole: 'end-user', body: 'I wrote before.' },
    ])

    expect(await readTicketTrigger(7, '48213', '902')).toMatchObject({ body: 'I wrote before.' })
    expect(getNewestComments).toHaveBeenCalledTimes(1)
    expect(getNewestComments).toHaveBeenCalledWith(7, 48213)
    expect(findComment).not.toHaveBeenCalled()
  })

  it('looks further back for the message an item names when a long ticket lists it neither first nor among the newest', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: { name: 'Marta', email: 'marta@example.com' },
      comments: [{ id: 1, public: true, authorRole: 'end-user', body: 'The box was open.' }],
      notice: 'Only the first 500 comments are included.',
    })
    getNewestComments.mockResolvedValue([
      { id: 903, public: true, authorRole: 'end-user', body: 'Where is my refund?' },
    ])
    findComment.mockResolvedValue({ id: 702, public: true, authorRole: 'end-user', body: 'Still broken.' })

    expect(await readTicketTrigger(7, '48213', '702')).toMatchObject({ body: 'Still broken.' })
    expect(findComment).toHaveBeenCalledTimes(1)
    expect(findComment).toHaveBeenCalledWith(7, 48213, '702')
  })

  it('falls back to the first message when the customer wrote none', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: null,
      comments: [{ public: true, authorRole: 'agent', body: 'Opened by phone.' }],
    })

    expect(await readTicketTrigger(7, '48213')).toMatchObject({ customer: '', body: 'Opened by phone.' })
  })

  it('takes no reply of an agent as the message when the customer wrote none and the description is a private note', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: { name: 'Marta', email: 'marta@example.com' },
      comments: [
        { public: false, authorRole: 'agent', body: 'Customer called about a refund.' },
        { public: true, authorRole: 'agent', body: 'We have refunded your order.' },
      ],
    })

    expect(await readTicketTrigger(7, '48213')).toMatchObject({ body: '' })
  })

  it('reads no message when the only one is a private note', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: null,
      comments: [{ public: false, authorRole: 'agent', body: 'Refund approved by finance.' }],
    })

    expect(await readTicketTrigger(7, '48213')).toMatchObject({ customer: '', body: '' })
  })

  it('reads the newest comments when the ticket has more than it could read in order', async () => {
    getTicket.mockResolvedValue({
      id: 48213,
      url: 'https://x.zendesk.com/agent/tickets/48213',
      subject: 'My order arrived broken',
      requester: { name: 'Marta', email: 'marta@example.com' },
      comments: [{ public: true, authorRole: 'end-user', body: 'The box was open.' }],
      notice: 'Only the first 500 comments are included.',
    })
    getNewestComments.mockResolvedValue([
      { public: false, authorRole: 'agent', body: 'Internal: carrier issue.' },
      { public: true, authorRole: 'end-user', body: 'Where is my refund?' },
      { public: true, authorRole: 'end-user', body: 'I wrote before.' },
    ])

    expect(await readTicketTrigger(7, '48213')).toMatchObject({ body: 'Where is my refund?' })
    expect(getNewestComments).toHaveBeenCalledTimes(1)
    expect(getNewestComments).toHaveBeenCalledWith(7, 48213)
  })
})

describe('findTicketItems', () => {
  it('runs once per ticket by naming each item after its ticket, on the newest message', async () => {
    const view = { id: '360001', title: 'Support inbox' }
    const since = new Date('2026-12-21T09:00:00Z')

    findCustomerMessages.mockResolvedValue({
      candidates: [
        { key: 'zendesk:48213:901', ref: '48213' },
        { key: 'zendesk:48213:902', ref: '48213' },
      ],
      notices: [],
      uncheckedSince: null,
    })

    const result = await findTicketItems(7, { values: { view, mode: FLOW_TICKET_MODE } }, since)

    expect(result).toEqual({
      items: [{ key: 'ticket:48213', ref: '48213', messageId: '902' }],
      retryFrom: null,
      tooBig: null,
    })
    expect(findCustomerMessages).toHaveBeenCalledTimes(1)
    expect(findCustomerMessages).toHaveBeenCalledWith(7, { views: [view], statuses: OPEN_STATUSES }, { since })
  })

  it('starts at the whole second, because Zendesk stamps messages to the second', async () => {
    const view = { id: '360001', title: 'Support inbox' }

    findCustomerMessages.mockResolvedValue({ candidates: [], notices: [], uncheckedSince: null })

    await findTicketItems(7, { values: { view, mode: FLOW_EACH_MESSAGE_MODE } }, new Date('2026-12-21T09:00:00.700Z'))

    expect(findCustomerMessages).toHaveBeenCalledTimes(1)
    expect(findCustomerMessages).toHaveBeenCalledWith(
      7,
      { views: [view], statuses: OPEN_STATUSES },
      { since: new Date('2026-12-21T09:00:00.000Z') }
    )
  })

  it('looks back 10 minutes for messages the view listed late, but never before the flow started watching', async () => {
    const view = { id: '360001', title: 'Support inbox' }
    const since = new Date('2026-12-21T09:00:00Z')
    const start = { values: { view, mode: FLOW_EACH_MESSAGE_MODE } }

    findCustomerMessages.mockResolvedValue({ candidates: [], notices: [], uncheckedSince: null })

    await findTicketItems(7, start, since, { watchedSince: new Date('2026-12-20T09:00:00Z') })
    await findTicketItems(7, start, since, { watchedSince: new Date('2026-12-21T08:56:00Z') })

    expect(findCustomerMessages).toHaveBeenCalledTimes(2)
    expect(findCustomerMessages.mock.calls).toEqual([
      [7, { views: [view], statuses: OPEN_STATUSES }, { since: new Date('2026-12-21T08:50:00Z') }],
      [7, { views: [view], statuses: OPEN_STATUSES }, { since: new Date('2026-12-21T08:56:00Z') }],
    ])
  })

  it('tries again from its checkpoint, not from the earlier start it read from, when a ticket could not be read', async () => {
    const view = { id: '360001', title: 'Support inbox' }
    const since = new Date('2026-12-21T09:00:00Z')
    const start = { values: { view, mode: FLOW_EACH_MESSAGE_MODE } }
    const lookedBackTo = new Date('2026-12-21T08:50:00Z')

    findCustomerMessages.mockResolvedValue({ candidates: [], notices: [], uncheckedSince: lookedBackTo })

    const found = await findTicketItems(7, start, since, { watchedSince: new Date('2026-12-20T09:00:00Z') })

    expect(found.retryFrom).toEqual(since)
  })

  it('runs on each customer message by naming each item after the message', async () => {
    const view = { id: '360001', title: 'Support inbox' }
    const since = new Date('2026-12-21T09:00:00Z')

    findCustomerMessages.mockResolvedValue({
      candidates: [
        { key: 'zendesk:48213:901', ref: '48213' },
        { key: 'zendesk:48213:902', ref: '48213' },
      ],
      notices: [],
      uncheckedSince: since,
    })

    const result = await findTicketItems(7, { values: { view, mode: FLOW_EACH_MESSAGE_MODE } }, since)

    expect(result).toEqual({
      items: [
        { key: 'zendesk:48213:901', ref: '48213', messageId: '901' },
        { key: 'zendesk:48213:902', ref: '48213', messageId: '902' },
      ],
      retryFrom: since,
      tooBig: null,
    })
  })

  it('says the view is too big for a flow when it had more tickets than it could check', async () => {
    const notice = 'Support inbox has more tickets than one run reads: only the newest ones were checked.'
    const view = { id: '360001', title: 'Support inbox' }
    const since = new Date('2026-12-21T09:00:00Z')

    findCustomerMessages.mockResolvedValue({
      candidates: [],
      notices: [notice],
      isTruncated: true,
      uncheckedSince: null,
    })

    const found = await findTicketItems(7, { values: { view, mode: FLOW_TICKET_MODE } }, since)

    expect(found.tooBig).toBe(
      'Its Zendesk view holds more tickets than a flow can read at once, so it could miss new messages. Narrow the view and turn the flow on again.'
    )
  })
})
