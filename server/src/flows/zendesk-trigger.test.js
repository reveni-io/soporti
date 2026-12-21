import { describe, it, expect, vi } from 'vitest'

vi.mock('../zendesk/client.js', () => ({ getTicket: vi.fn() }))

const { getTicket } = await import('../zendesk/client.js')
const { readTicketTrigger } = await import('./zendesk-trigger.js')

const TICKET = {
  id: 48213,
  url: 'https://x.zendesk.com/agent/tickets/48213',
  subject: 'My order arrived broken',
  requester: { name: 'Marta', email: 'marta@example.com' },
}

describe('readTicketTrigger', () => {
  it('takes the last message the customer wrote', async () => {
    getTicket.mockResolvedValue({
      ...TICKET,
      comments: [
        { public: true, authorRole: 'end-user', body: 'The box was open.' },
        { public: true, authorRole: 'agent', body: 'Sorry, checking.' },
        { public: true, authorRole: 'end-user', body: 'I need them on Friday.' },
        { public: false, authorRole: 'agent', body: 'Internal: carrier issue.' },
      ],
    })

    expect(await readTicketTrigger(7, '48213')).toEqual({
      id: '48213',
      url: TICKET.url,
      subject: TICKET.subject,
      customer: 'Marta',
      body: 'I need them on Friday.',
    })
    expect(getTicket).toHaveBeenCalledWith(7, '48213')
  })

  it('falls back to the first message when the customer wrote none', async () => {
    getTicket.mockResolvedValue({
      ...TICKET,
      requester: null,
      comments: [{ public: true, authorRole: 'agent', body: 'Opened by phone.' }],
    })

    expect(await readTicketTrigger(7, '48213')).toMatchObject({ customer: '', body: 'Opened by phone.' })
  })
})
