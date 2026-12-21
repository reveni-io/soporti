import { describe, it, expect, vi } from 'vitest'

vi.mock('./zendesk-trigger.js', () => ({ findTicketItems: vi.fn(), readTicketTrigger: vi.fn() }))

const { readTicketTrigger } = await import('./zendesk-trigger.js')
const { findTriggerSource } = await import('./triggers.js')

function graphStartingWith(type) {
  return {
    blocks: [
      { id: 'b', type: 'agent' },
      { id: 'a', type },
    ],
    lines: [],
  }
}

describe('findTriggerSource', () => {
  it('reads the Zendesk ticket of each item, and the one asked for when run by hand', async () => {
    readTicketTrigger.mockImplementation(async (_userId, ref) => ({ id: ref }))
    const source = findTriggerSource(graphStartingWith('zendesk_tickets'))

    expect(source.needsTicket).toBe(true)
    expect(await source.readItem(7, { key: 'ticket:48213', ref: '48213' })).toEqual({ id: '48213' })
    expect(await source.readManual(7, '48217')).toEqual({ id: '48217' })
    expect(readTicketTrigger).toHaveBeenCalledTimes(2)
    expect(source.readSample({ subject: 'Damaged', customer: 'Alex', body: 'It broke.' })).toEqual({
      id: '',
      url: '',
      subject: 'Damaged',
      customer: 'Alex',
      body: 'It broke.',
    })
  })

  it('gives a scheduled flow the time it is due, and now when run by hand', async () => {
    const source = findTriggerSource(graphStartingWith('schedule'))
    const trigger = { at: '2026-12-18T12:00:00.000Z', since: '' }

    expect(source.needsTicket).toBe(false)
    expect(await source.readItem(7, { key: `run:${trigger.at}`, trigger })).toEqual(trigger)
    expect(await source.readManual(7, '')).toEqual({ at: expect.any(String), since: '' })
    expect(source.readSample({})).toEqual({ at: expect.any(String), since: '' })
  })
})
