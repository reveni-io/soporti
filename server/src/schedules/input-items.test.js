import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/schedule-input-items.js', () => ({
  deferItems: vi.fn(),
  findSettledKeys: vi.fn(),
  listRetryItems: vi.fn(),
  pruneItems: vi.fn(),
  retireItems: vi.fn(),
  startItems: vi.fn(),
}))
vi.mock('../db/schedules.js', () => ({ markInputChecked: vi.fn() }))
vi.mock('./zendesk-input.js', () => ({ findItems: vi.fn(), recheckItem: vi.fn(), describeItem: vi.fn() }))
vi.mock('./gmail-input.js', () => ({ findItems: vi.fn(), recheckItem: vi.fn(), describeItem: vi.fn() }))

const ledger = await import('../db/schedule-input-items.js')
const { markInputChecked } = await import('../db/schedules.js')
const zendeskInput = await import('./zendesk-input.js')
const gmailInput = await import('./gmail-input.js')
const { collectInputItems, describeInputItem, inputWindowStart } = await import('./input-items.js')

const NOW = new Date('2026-12-15T10:00:00Z')
const ZENDESK_SETTINGS = { source: 'zendesk', mode: 'each', views: [{ id: '1', title: 'Legal' }], statuses: ['open'] }
const SCHEDULE = {
  id: 4,
  userId: 7,
  frequency: 'hourly',
  timezone: 'Europe/Madrid',
  inputCheckedAt: null,
  input: ZENDESK_SETTINGS,
}

function item(ref, messageId) {
  return { key: `zendesk:${ref}:${messageId}`, ref: String(ref), label: `#${ref}`, url: `https://t/${ref}` }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  ledger.listRetryItems.mockResolvedValue([])
  ledger.findSettledKeys.mockResolvedValue(new Set())
  zendeskInput.findItems.mockResolvedValue({ items: [], notices: [] })
})

describe('inputWindowStart', () => {
  it.each([
    ['hourly', '2026-12-15T09:00:00.000Z'],
    ['daily', '2026-12-14T10:00:00.000Z'],
    ['weekdays', '2026-12-14T10:00:00.000Z'],
    ['weekly', '2026-12-08T10:00:00.000Z'],
    ['monthly', '2026-11-14T10:00:00.000Z'],
    ['once', '2026-12-14T10:00:00.000Z'],
  ])('looks back one %s period on the first run', (frequency, expected) => {
    expect(inputWindowStart({ frequency, inputCheckedAt: null }, NOW).toISOString()).toBe(expected)
  })

  it('starts ten minutes before the last time the input was read', () => {
    const start = inputWindowStart({ frequency: 'daily', inputCheckedAt: '2026-12-15T09:00:00Z' }, NOW)

    expect(start.toISOString()).toBe('2026-12-15T08:50:00.000Z')
  })
})

describe('collectInputItems', () => {
  it('reads the source over the window and starts the new items', async () => {
    zendeskInput.findItems.mockResolvedValue({ items: [item(101, 1), item(102, 2)], notices: ['A notice.'] })

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(zendeskInput.findItems).toHaveBeenCalledWith(7, ZENDESK_SETTINGS, {
      since: new Date('2026-12-15T09:00:00Z'),
      timezone: 'Europe/Madrid',
    })
    expect(collected).toEqual({ items: [item(101, 1), item(102, 2)], notices: ['A notice.'] })
    expect(ledger.startItems).toHaveBeenCalledWith(4, 'zendesk', [item(101, 1), item(102, 2)])
    expect(ledger.deferItems).toHaveBeenCalledWith(4, 'zendesk', [])
    expect(markInputChecked).toHaveBeenCalledWith(4, NOW)
    expect(ledger.pruneItems).toHaveBeenCalledWith(4, new Date('2026-11-15T10:00:00Z'))
  })

  it('leaves out the items already done or out of attempts', async () => {
    zendeskInput.findItems.mockResolvedValue({ items: [item(101, 1), item(102, 2)], notices: [] })
    ledger.findSettledKeys.mockResolvedValue(new Set(['zendesk:101:1']))

    const { items } = await collectInputItems(SCHEDULE, NOW)

    expect(ledger.findSettledKeys).toHaveBeenCalledWith(4, ['zendesk:101:1', 'zendesk:102:2'])
    expect(items).toEqual([item(102, 2)])
  })

  it('retries the pending items that did not change, once, and retires the ones that did', async () => {
    ledger.listRetryItems.mockResolvedValue([
      { itemKey: 'zendesk:101:1', ref: '101' },
      { itemKey: 'zendesk:102:2', ref: '102' },
      { itemKey: 'zendesk:103:3', ref: '103' },
      { itemKey: 'zendesk:104:4', ref: '104' },
    ])
    zendeskInput.recheckItem.mockImplementation(async (_, row) => {
      if (row.ref === '101') return item(101, 1)
      if (row.ref === '102') return item(102, 5)
      if (row.ref === '103') throw new Error('Zendesk refused the request')
      return null
    })
    zendeskInput.findItems.mockResolvedValue({ items: [item(101, 1), item(102, 5)], notices: [] })

    const { items } = await collectInputItems(SCHEDULE, NOW)

    expect(ledger.listRetryItems).toHaveBeenCalledWith(4, 'zendesk')
    expect(zendeskInput.recheckItem).toHaveBeenCalledWith(
      7,
      { itemKey: 'zendesk:101:1', ref: '101' },
      {
        timezone: 'Europe/Madrid',
      }
    )
    expect(ledger.retireItems).toHaveBeenCalledWith(4, ['zendesk:102:2', 'zendesk:103:3', 'zendesk:104:4'])
    expect(items).toEqual([item(101, 1), item(102, 5)])
  })

  it('keeps up to 200 items for the run and defers the rest with a notice', async () => {
    const found = Array.from({ length: 203 }, (_, index) => item(index, index))
    zendeskInput.findItems.mockResolvedValue({ items: found, notices: [] })

    const { items, notices } = await collectInputItems(SCHEDULE, NOW)

    expect(items).toHaveLength(200)
    expect(ledger.deferItems).toHaveBeenCalledWith(4, 'zendesk', found.slice(200))
    expect(notices).toEqual(['3 more tickets wait for the next run: a run handles up to 200.'])
  })

  it('reads gmail threads for a gmail input', async () => {
    gmailInput.findItems.mockResolvedValue({ items: [], notices: [] })
    const schedule = { ...SCHEDULE, input: { source: 'gmail', mode: 'all', query: 'label:legal' } }

    await collectInputItems(schedule, NOW)

    expect(gmailInput.findItems).toHaveBeenCalledWith(7, schedule.input, expect.any(Object))
    expect(ledger.listRetryItems).toHaveBeenCalledWith(4, 'gmail')
    expect(zendeskInput.findItems).not.toHaveBeenCalled()
  })

  it('does not mark the input as read when the source cannot be read', async () => {
    zendeskInput.findItems.mockRejectedValue(new Error('Could not read the Zendesk view "Legal"'))

    await expect(collectInputItems(SCHEDULE, NOW)).rejects.toThrow('Could not read the Zendesk view "Legal"')
    expect(markInputChecked).not.toHaveBeenCalled()
    expect(ledger.startItems).not.toHaveBeenCalled()
  })
})

describe('describeInputItem', () => {
  it('hands the item to its source with the owner and the settings', async () => {
    zendeskInput.describeItem.mockResolvedValue('{"ticket":{}}')

    expect(await describeInputItem(SCHEDULE, item(101, 1))).toBe('{"ticket":{}}')
    expect(zendeskInput.describeItem).toHaveBeenCalledWith(item(101, 1), { userId: 7, settings: ZENDESK_SETTINGS })
  })
})
