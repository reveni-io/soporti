import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  FLOW_AGENT_BLOCK,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_SCHEDULE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../constants.js'

vi.mock('./zendesk-trigger.js', () => ({ findTicketItems: vi.fn(), readTicketTrigger: vi.fn() }))
vi.mock('./gmail-trigger.js', () => ({ findEmailItems: vi.fn(), readEmailTrigger: vi.fn(), readNewestEmail: vi.fn() }))

const { readTicketTrigger } = await import('./zendesk-trigger.js')
const { readEmailTrigger, readNewestEmail } = await import('./gmail-trigger.js')
const { findTriggerSource } = await import('./triggers.js')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('findTriggerSource', () => {
  it('reads the Zendesk ticket and message of each item, and the ticket asked for when run by hand', async () => {
    readTicketTrigger.mockImplementation(async (_userId, ref) => ({ id: ref }))

    const graph = {
      blocks: [
        { id: 'b', type: FLOW_AGENT_BLOCK },
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK },
      ],
      lines: [],
    }

    const source = findTriggerSource(graph)

    expect(source.needsTicket).toBe(true)
    expect(await source.readItem(7, { key: 'ticket:48213', ref: '48213', messageId: '901' })).toEqual({ id: '48213' })
    expect(await source.readManual(7, '48217')).toEqual({ id: '48217' })
    expect(readTicketTrigger).toHaveBeenCalledTimes(2)
    expect(readTicketTrigger.mock.calls).toEqual([
      [7, '48213', '901'],
      [7, '48217'],
    ])
    expect(source.readSample({ subject: 'Damaged', customer: 'Alex', body: 'It broke.' })).toEqual({
      id: '',
      url: '',
      subject: 'Damaged',
      customer: 'Alex',
      body: 'It broke.',
    })
  })

  it('reads the email thread of each item, and the newest email that matches when run by hand', async () => {
    readEmailTrigger.mockImplementation(async (_userId, { threadId, messageId }) => {
      return { id: `${threadId}/${messageId}` }
    })
    readNewestEmail.mockResolvedValue({ id: 'newest' })

    const start = { id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK, values: { query: 'label:legal' } }
    const graph = {
      blocks: [
        { id: 'b', type: FLOW_AGENT_BLOCK },
        { id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK },
      ],
      lines: [],
    }

    const source = findTriggerSource(graph)

    expect(source.needsTicket).toBe(false)
    expect(source.needsSample).toBe(true)
    expect(await source.readItem(7, { key: 'thread:t1', ref: 't1', messageId: 'm2' })).toEqual({ id: 't1/m2' })
    expect(await source.readManual(7, '', start)).toEqual({ id: 'newest' })
    expect(readNewestEmail).toHaveBeenCalledTimes(1)
    expect(readNewestEmail).toHaveBeenCalledWith(7, start)
    expect(source.readSample({ subject: 'Delete my data', customer: 'Alex', body: 'Please.' })).toEqual({
      id: '',
      url: '',
      subject: 'Delete my data',
      from: 'Alex',
      body: 'Please.',
    })
  })

  it('gives a scheduled flow the time it is due, and now when run by hand', async () => {
    const graph = {
      blocks: [
        { id: 'b', type: FLOW_AGENT_BLOCK },
        { id: 'a', type: FLOW_SCHEDULE_BLOCK },
      ],
      lines: [],
    }

    const source = findTriggerSource(graph)
    const trigger = { at: '2026-12-18T12:00:00.000Z', since: '' }

    expect(source.needsTicket).toBe(false)
    expect(await source.readItem(7, { key: `run:${trigger.at}`, trigger })).toEqual(trigger)
    expect(await source.readManual(7, '')).toEqual({ at: expect.any(String), since: '' })
    expect(source.readSample({})).toEqual({ at: expect.any(String), since: '' })
  })
})
