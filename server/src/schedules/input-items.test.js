import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/schedule-input-items.js', () => ({
  deferItems: vi.fn(),
  findGivenUpKeys: vi.fn(),
  findSettledKeys: vi.fn(),
  listRetryItems: vi.fn(),
  pruneItems: vi.fn(),
  retireItems: vi.fn(),
  settleTemporaryFailures: vi.fn(),
  spendAttempt: vi.fn(),
  startItems: vi.fn(),
}))
vi.mock('../db/schedules.js', () => ({ markInputChecked: vi.fn() }))
vi.mock('./zendesk-input.js', () => ({
  findCandidates: vi.fn(),
  recheckCandidate: vi.fn(),
  readItem: vi.fn(),
  linkRef: vi.fn(),
  describeItem: vi.fn(),
}))
vi.mock('./gmail-input.js', () => ({
  findCandidates: vi.fn(),
  recheckCandidate: vi.fn(),
  readItem: vi.fn(),
  linkRef: vi.fn(),
  describeItem: vi.fn(),
}))

const ledger = await import('../db/schedule-input-items.js')
const { markInputChecked } = await import('../db/schedules.js')
const zendeskInput = await import('./zendesk-input.js')
const gmailInput = await import('./gmail-input.js')
const { collectInputItems, describeInputItem, hasInputToReport, inputWindowStart } = await import('./input-items.js')

const NOW = new Date('2026-12-15T10:00:00Z')
const ZENDESK_SETTINGS = { source: 'zendesk', mode: 'each', views: [{ id: '1', title: 'Legal' }], statuses: ['open'] }
const GMAIL_SETTINGS = { source: 'gmail', mode: 'each', query: 'label:legal' }
const SCHEDULE = {
  id: 4,
  userId: 7,
  frequency: 'hourly',
  timezone: 'Europe/Madrid',
  inputCheckedAt: null,
  input: ZENDESK_SETTINGS,
}

function candidate(ref, messageId) {
  return { key: `zendesk:${ref}:${messageId}`, ref: String(ref) }
}

function item(ref, messageId) {
  return { ...candidate(ref, messageId), label: `#${ref}`, url: `https://t/${ref}`, data: { id: String(ref) } }
}

function found(candidates, extra = {}) {
  return { candidates, notices: [], uncheckedSince: null, ...extra }
}

function email(threadId, arrivedAt) {
  return { key: `gmail:${threadId}:m-${threadId}`, ref: threadId, arrivedAt: new Date(arrivedAt) }
}

function gmailSearchAfter(labelled) {
  return async (_userId, _settings, { since }) => {
    const matching = labelled.filter(entry => entry.arrivedAt >= since)

    return found(matching.map(({ key, ref }) => ({ key, ref })))
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  ledger.listRetryItems.mockResolvedValue([])
  ledger.startItems.mockResolvedValue([])
  ledger.findSettledKeys.mockResolvedValue(new Set())
  ledger.findGivenUpKeys.mockResolvedValue(new Set())
  zendeskInput.findCandidates.mockResolvedValue(found([]))
  zendeskInput.readItem.mockImplementation(async (_, picked) => item(picked.ref, picked.key.split(':').at(-1)))
  gmailInput.readItem.mockImplementation(async (_, picked) => ({ ...picked, label: picked.ref, url: 'u', data: {} }))
})

describe('inputWindowStart', () => {
  it.each([
    ['every_15_minutes', '2026-12-15T09:45:00.000Z'],
    ['every_30_minutes', '2026-12-15T09:30:00.000Z'],
    ['hourly', '2026-12-15T09:00:00.000Z'],
    ['daily', '2026-12-14T10:00:00.000Z'],
    ['weekdays', '2026-12-14T10:00:00.000Z'],
    ['weekly', '2026-12-08T10:00:00.000Z'],
    ['monthly', '2026-11-14T10:00:00.000Z'],
    ['once', '2026-12-14T10:00:00.000Z'],
  ])('looks back one %s period on the first run', (frequency, expected) => {
    expect(inputWindowStart({ frequency, inputCheckedAt: null }, NOW).toISOString()).toBe(expected)
  })

  it('starts ten minutes before the last time a zendesk input was read', () => {
    const schedule = { frequency: 'daily', inputCheckedAt: '2026-12-15T09:00:00Z', input: ZENDESK_SETTINGS }

    expect(inputWindowStart(schedule, NOW).toISOString()).toBe('2026-12-15T08:50:00.000Z')
  })

  it('starts six hours before the last time a gmail input was read, so a label put late still matches', () => {
    const schedule = { frequency: 'daily', inputCheckedAt: '2026-12-15T09:00:00Z', input: GMAIL_SETTINGS }

    expect(inputWindowStart(schedule, NOW).toISOString()).toBe('2026-12-15T03:00:00.000Z')
  })
})

describe('collectInputItems', () => {
  it('lists the candidates over the window, starts them and reads only those', async () => {
    zendeskInput.findCandidates.mockResolvedValue(
      found([candidate(101, 1), candidate(102, 2)], { notices: ['A notice.'] })
    )

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(zendeskInput.findCandidates).toHaveBeenCalledWith(7, ZENDESK_SETTINGS, {
      since: new Date('2026-12-15T09:00:00Z'),
      timezone: 'Europe/Madrid',
    })
    expect(collected).toEqual({ items: [item(101, 1), item(102, 2)], notices: ['A notice.'], failedReads: 0 })
    expect(ledger.startItems).toHaveBeenCalledWith(4, 'zendesk', [candidate(101, 1), candidate(102, 2)])
    expect(zendeskInput.readItem).toHaveBeenCalledTimes(2)
    expect(zendeskInput.readItem).toHaveBeenCalledWith(7, candidate(101, 1), { timezone: 'Europe/Madrid' })
    expect(markInputChecked).toHaveBeenCalledWith(4, NOW)
    expect(ledger.pruneItems).toHaveBeenCalledWith(4, new Date('2026-11-15T10:00:00Z'))
  })

  it('leaves out the candidates already done or out of attempts before reading them', async () => {
    zendeskInput.findCandidates.mockResolvedValue(found([candidate(101, 1), candidate(102, 2)]))
    ledger.findSettledKeys.mockResolvedValue(new Set(['zendesk:101:1']))

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(ledger.findSettledKeys).toHaveBeenCalledWith(4, ['zendesk:101:1', 'zendesk:102:2'])
    expect(collected.items).toEqual([item(102, 2)])
    expect(zendeskInput.readItem).toHaveBeenCalledTimes(1)
  })

  it('retries the pending items that did not change, once, and retires the ones that changed', async () => {
    ledger.listRetryItems.mockResolvedValue([
      { itemKey: 'zendesk:101:1', ref: '101' },
      { itemKey: 'zendesk:102:2', ref: '102' },
      { itemKey: 'zendesk:103:3', ref: '103' },
    ])
    zendeskInput.recheckCandidate.mockImplementation(async (_, row) => {
      if (row.ref === '101') return candidate(101, 1)
      if (row.ref === '102') return candidate(102, 9)
      return null
    })
    zendeskInput.findCandidates.mockResolvedValue(found([candidate(101, 1)]))

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(ledger.listRetryItems).toHaveBeenCalledWith(4, 'zendesk')
    expect(collected.items).toEqual([item(101, 1)])
    expect(ledger.retireItems).toHaveBeenNthCalledWith(1, 4, ['zendesk:102:2', 'zendesk:103:3'])
  })

  it('marks only the items an earlier run already started as a retry', async () => {
    zendeskInput.findCandidates.mockResolvedValue(found([candidate(101, 1), candidate(102, 2)]))
    ledger.startItems.mockResolvedValue(['zendesk:101:1'])

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(collected.items).toEqual([{ ...item(101, 1), isRetry: true }, item(102, 2)])
  })

  it('keeps a pending item it cannot recheck, spending one of its attempts so it stops after three', async () => {
    ledger.listRetryItems.mockResolvedValue([{ itemKey: 'zendesk:101:1', ref: '101' }])
    zendeskInput.recheckCandidate.mockRejectedValue(new Error('Zendesk answered 429.'))

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(collected.items).toEqual([])
    expect(ledger.spendAttempt).toHaveBeenCalledTimes(1)
    expect(ledger.spendAttempt).toHaveBeenCalledWith(4, ['zendesk:101:1'])
    expect(ledger.retireItems).toHaveBeenNthCalledWith(1, 4, [])
  })

  it('keeps up to 200 candidates for the run and defers the rest by key, without reading them', async () => {
    const candidates = Array.from({ length: 203 }, (_, index) => candidate(index + 1, index + 1))
    zendeskInput.findCandidates.mockResolvedValue(found(candidates))

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(collected.items).toHaveLength(200)
    expect(zendeskInput.readItem).toHaveBeenCalledTimes(200)
    expect(ledger.deferItems).toHaveBeenCalledWith(4, 'zendesk', candidates.slice(200))
    expect(collected.notices).toEqual(['3 more tickets wait for the next run: a run handles up to 200.'])
  })

  it('leaves a candidate it cannot read pending for the next run and retires one that no longer applies', async () => {
    zendeskInput.findCandidates.mockResolvedValue(found([candidate(101, 1), candidate(102, 2), candidate(103, 3)]))
    zendeskInput.readItem.mockImplementation(async (_, picked) => {
      if (picked.ref === '102') throw new Error('Zendesk answered 429.')
      if (picked.ref === '103') return null
      return item(101, 1)
    })

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(collected).toEqual({
      items: [item(101, 1)],
      notices: ['1 ticket could not be read: the next run tries again.'],
      failedReads: 1,
    })
    expect(ledger.startItems).toHaveBeenCalledWith(4, 'zendesk', [
      candidate(101, 1),
      candidate(102, 2),
      candidate(103, 3),
    ])
    expect(ledger.retireItems).toHaveBeenLastCalledWith(4, ['zendesk:103:3'])
    expect(ledger.settleTemporaryFailures).toHaveBeenCalledTimes(1)
    expect(ledger.settleTemporaryFailures).toHaveBeenCalledWith(4, [], NOW)
  })

  it('gives the attempt back to an email gmail could not read for the moment, and only to that one', async () => {
    const schedule = { ...SCHEDULE, input: GMAIL_SETTINGS }
    const busy = Object.assign(new Error('Gmail is rate-limiting requests. Try again shortly.'), { isTemporary: true })
    gmailInput.findCandidates.mockResolvedValue(found([email('t1', NOW), email('t2', NOW), email('t3', NOW)]))
    gmailInput.readItem.mockImplementation(async (_, picked) => {
      if (picked.ref === 't1') throw busy
      if (picked.ref === 't2') throw new Error('Gmail found nothing with that id.')
      return { ...picked, label: picked.ref, url: 'u', data: {} }
    })

    const collected = await collectInputItems(schedule, NOW)

    expect(collected.items.map(entry => entry.ref)).toEqual(['t3'])
    expect(collected.notices).toEqual(['2 email threads could not be read: the next run tries again.'])
    expect(ledger.settleTemporaryFailures).toHaveBeenCalledTimes(1)
    expect(ledger.settleTemporaryFailures).toHaveBeenCalledWith(4, ['gmail:t1:m-t1'], NOW)
  })

  it('lists with its link an email given up on instead of promising the next run tries it again', async () => {
    const schedule = { ...SCHEDULE, input: GMAIL_SETTINGS }
    gmailInput.findCandidates.mockResolvedValue(found([email('t1', NOW), email('t2', NOW), email('t3', NOW)]))
    gmailInput.readItem.mockImplementation(async (_, picked) => {
      if (picked.ref === 't3') return { ...picked, label: picked.ref, url: 'u', data: {} }
      throw new Error('Gmail found nothing with that id.')
    })
    ledger.findGivenUpKeys.mockResolvedValue(new Set(['gmail:t2:m-t2']))
    gmailInput.linkRef.mockResolvedValue('https://mail.google.com/mail/u/?authuser=support%40acme.test#all/t2')

    const collected = await collectInputItems(schedule, NOW)

    expect(collected.failedReads).toBe(2)
    expect(collected.notices).toEqual([
      '1 email thread could not be read: the next run tries again.',
      'Given up after 3 tries or 24 hours of failures, and not tried again: [email thread t2](https://mail.google.com/mail/u/?authuser=support%40acme.test#all/t2).',
    ])
    expect(ledger.findGivenUpKeys).toHaveBeenCalledTimes(1)
    expect(ledger.findGivenUpKeys).toHaveBeenCalledWith(4, ['gmail:t1:m-t1', 'gmail:t2:m-t2'])
    expect(gmailInput.linkRef).toHaveBeenCalledTimes(1)
    expect(gmailInput.linkRef).toHaveBeenCalledWith(7, 't2')
  })

  it('names a given-up ticket without a link when zendesk cannot say where it is', async () => {
    zendeskInput.findCandidates.mockResolvedValue(found([candidate(101, 1)]))
    zendeskInput.readItem.mockRejectedValue(new Error('Zendesk is not connected for this user.'))
    ledger.findGivenUpKeys.mockResolvedValue(new Set(['zendesk:101:1']))
    zendeskInput.linkRef.mockResolvedValue(null)

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(collected.notices).toEqual(['Given up after 3 tries, and not tried again: ticket 101.'])
  })

  it('still lists a given-up email when its link cannot be looked up', async () => {
    const schedule = { ...SCHEDULE, input: GMAIL_SETTINGS }
    gmailInput.findCandidates.mockResolvedValue(found([email('t1', NOW)]))
    gmailInput.readItem.mockRejectedValue(new Error('Gmail found nothing with that id.'))
    ledger.findGivenUpKeys.mockResolvedValue(new Set(['gmail:t1:m-t1']))
    gmailInput.linkRef.mockRejectedValue(new Error('database unavailable'))

    const collected = await collectInputItems(schedule, NOW)

    expect(collected.notices).toEqual([
      'Given up after 3 tries or 24 hours of failures, and not tried again: email thread t1.',
    ])
  })

  it('lists a pending ticket given up on because it could not be checked again, without counting it twice', async () => {
    ledger.listRetryItems.mockResolvedValue([
      { itemKey: 'zendesk:101:1', ref: '101' },
      { itemKey: 'zendesk:102:2', ref: '102' },
    ])
    zendeskInput.recheckCandidate.mockRejectedValue(new Error('Zendesk answered 500.'))
    zendeskInput.findCandidates.mockResolvedValue(found([candidate(102, 2)]))
    ledger.findGivenUpKeys.mockResolvedValue(new Set(['zendesk:101:1']))
    zendeskInput.linkRef.mockResolvedValue('https://acme.zendesk.com/agent/tickets/101')

    const collected = await collectInputItems(SCHEDULE, NOW)

    expect(collected.items).toEqual([item(102, 2)])
    expect(collected.failedReads).toBe(1)
    expect(collected.notices).toEqual([
      'Given up after 3 tries, and not tried again: [ticket 101](https://acme.zendesk.com/agent/tickets/101).',
    ])
    expect(ledger.findGivenUpKeys).toHaveBeenCalledTimes(1)
    expect(ledger.findGivenUpKeys).toHaveBeenCalledWith(4, ['zendesk:101:1'])
  })

  it('moves the window only up to the earliest ticket it could not check', async () => {
    zendeskInput.findCandidates.mockResolvedValue(found([], { uncheckedSince: new Date('2026-12-15T09:20:00Z') }))

    await collectInputItems(SCHEDULE, NOW)

    expect(markInputChecked).toHaveBeenCalledWith(4, new Date('2026-12-15T09:20:00Z'))
  })

  it('never moves the window back before where the last run left it, when a ticket keeps failing', async () => {
    const schedule = { ...SCHEDULE, inputCheckedAt: '2026-12-15T09:30:00Z' }

    zendeskInput.findCandidates.mockResolvedValue(found([], { uncheckedSince: new Date('2026-12-15T09:20:00Z') }))

    await collectInputItems(schedule, NOW)

    expect(markInputChecked).toHaveBeenCalledTimes(1)
    expect(markInputChecked).toHaveBeenCalledWith(4, new Date('2026-12-15T09:30:00Z'))
  })

  it('keeps no ledger for a one-off routine, whose row is gone once it is claimed', async () => {
    const candidates = Array.from({ length: 201 }, (_, index) => candidate(index + 1, index + 1))
    zendeskInput.findCandidates.mockResolvedValue(found(candidates))

    const collected = await collectInputItems({ ...SCHEDULE, frequency: 'once' }, NOW)

    expect(collected.items).toHaveLength(200)
    expect(collected.notices).toEqual(['1 more tickets were left out: a run handles up to 200.'])
    expect(ledger.startItems).not.toHaveBeenCalled()
    expect(ledger.findGivenUpKeys).not.toHaveBeenCalled()
    expect(ledger.deferItems).not.toHaveBeenCalled()
    expect(markInputChecked).not.toHaveBeenCalled()
    expect(ledger.pruneItems).not.toHaveBeenCalled()
  })

  it('does not promise a next run to a one-off routine whose ticket could not be read', async () => {
    zendeskInput.findCandidates.mockResolvedValue(found([candidate(101, 1)]))
    zendeskInput.readItem.mockRejectedValue(new Error('Zendesk answered 500.'))

    const collected = await collectInputItems({ ...SCHEDULE, frequency: 'once' }, NOW)

    expect(collected.notices).toEqual(['1 ticket could not be read.'])
    expect(ledger.findGivenUpKeys).not.toHaveBeenCalled()
  })

  it('lists gmail threads for a gmail input', async () => {
    const schedule = { ...SCHEDULE, input: { source: 'gmail', mode: 'all', query: 'label:legal' } }
    gmailInput.findCandidates.mockResolvedValue(found([{ key: 'gmail:t1:m1', ref: 't1' }]))
    gmailInput.readItem.mockResolvedValue({ key: 'gmail:t1:m1', ref: 't1', label: 'Hi', url: 'u', data: {} })

    const collected = await collectInputItems(schedule, NOW)

    expect(collected.items.map(entry => entry.key)).toEqual(['gmail:t1:m1'])
    expect(ledger.startItems).toHaveBeenCalledWith(4, 'gmail', [{ key: 'gmail:t1:m1', ref: 't1' }])
    expect(zendeskInput.findCandidates).not.toHaveBeenCalled()
  })

  it('retires a pending email whose reply went out after all, instead of answering it again', async () => {
    const schedule = { ...SCHEDULE, inputCheckedAt: '2026-12-15T09:00:00Z', input: GMAIL_SETTINGS }
    ledger.listRetryItems.mockResolvedValue([{ itemKey: 'gmail:t1:m-t1', ref: 't1' }])
    gmailInput.recheckCandidate.mockImplementation((_, row) => ({ key: row.itemKey, ref: row.ref }))
    gmailInput.findCandidates.mockResolvedValue(found([]))
    gmailInput.readItem.mockResolvedValue(null)

    const collected = await collectInputItems(schedule, NOW)

    expect(gmailInput.readItem).toHaveBeenCalledTimes(1)
    expect(gmailInput.readItem).toHaveBeenCalledWith(
      7,
      { key: 'gmail:t1:m-t1', ref: 't1' },
      { timezone: 'Europe/Madrid' }
    )
    expect(collected.items).toEqual([])
    expect(ledger.retireItems).toHaveBeenCalledTimes(2)
    expect(ledger.retireItems).toHaveBeenNthCalledWith(1, 4, [])
    expect(ledger.retireItems).toHaveBeenNthCalledWith(2, 4, ['gmail:t1:m-t1'])
  })

  it('retries a pending email it archived or marked as read even though the search no longer finds it', async () => {
    const schedule = {
      ...SCHEDULE,
      inputCheckedAt: '2026-12-15T09:00:00Z',
      input: { ...GMAIL_SETTINGS, query: 'in:inbox is:unread' },
    }
    ledger.listRetryItems.mockResolvedValue([{ itemKey: 'gmail:t1:m-t1', ref: 't1' }])
    gmailInput.recheckCandidate.mockImplementation((_, row) => ({ key: row.itemKey, ref: row.ref }))
    gmailInput.findCandidates.mockResolvedValue(found([{ key: 'gmail:t2:m-t2', ref: 't2' }]))

    const collected = await collectInputItems(schedule, NOW)

    expect(collected.items.map(entry => entry.ref)).toEqual(['t1', 't2'])
    expect(gmailInput.readItem).toHaveBeenCalledTimes(2)
    expect(gmailInput.readItem).toHaveBeenCalledWith(
      7,
      { key: 'gmail:t1:m-t1', ref: 't1' },
      { timezone: 'Europe/Madrid' }
    )
    expect(ledger.startItems).toHaveBeenCalledTimes(1)
    expect(ledger.startItems).toHaveBeenCalledWith(4, 'gmail', [
      { key: 'gmail:t1:m-t1', ref: 't1' },
      { key: 'gmail:t2:m-t2', ref: 't2' },
    ])
    expect(ledger.retireItems).not.toHaveBeenCalledWith(4, ['gmail:t1:m-t1'])
  })

  it('takes an email labelled after the last run when it arrived up to six hours before it', async () => {
    const schedule = { ...SCHEDULE, inputCheckedAt: '2026-12-15T09:00:00Z', input: GMAIL_SETTINGS }
    gmailInput.findCandidates.mockImplementation(
      gmailSearchAfter([email('t1', '2026-12-15T08:30:00Z'), email('t2', '2026-12-15T02:50:00Z')])
    )

    const collected = await collectInputItems(schedule, NOW)

    expect(collected.items.map(entry => entry.ref)).toEqual(['t1'])
    expect(ledger.startItems).toHaveBeenCalledWith(4, 'gmail', [{ key: 'gmail:t1:m-t1', ref: 't1' }])
    expect(markInputChecked).toHaveBeenCalledWith(4, NOW)
  })

  it('does not read again an email already done that is still inside the gmail window', async () => {
    const schedule = { ...SCHEDULE, inputCheckedAt: '2026-12-15T09:00:00Z', input: GMAIL_SETTINGS }
    gmailInput.findCandidates.mockImplementation(
      gmailSearchAfter([email('t1', '2026-12-15T08:30:00Z'), email('t2', '2026-12-15T07:00:00Z')])
    )
    ledger.findSettledKeys.mockResolvedValue(new Set(['gmail:t2:m-t2']))

    const collected = await collectInputItems(schedule, NOW)

    expect(ledger.findSettledKeys).toHaveBeenCalledWith(4, ['gmail:t1:m-t1', 'gmail:t2:m-t2'])
    expect(collected.items.map(entry => entry.ref)).toEqual(['t1'])
    expect(gmailInput.readItem).toHaveBeenCalledTimes(1)
    expect(gmailInput.readItem).toHaveBeenCalledWith(
      7,
      { key: 'gmail:t1:m-t1', ref: 't1' },
      { timezone: 'Europe/Madrid' }
    )
    expect(ledger.startItems).toHaveBeenCalledWith(4, 'gmail', [{ key: 'gmail:t1:m-t1', ref: 't1' }])
  })

  it('does not mark the input as read when the source cannot be listed', async () => {
    zendeskInput.findCandidates.mockRejectedValue(new Error('Could not read the Zendesk view "Legal"'))

    await expect(collectInputItems(SCHEDULE, NOW)).rejects.toThrow('Could not read the Zendesk view "Legal"')
    expect(markInputChecked).not.toHaveBeenCalled()
    expect(ledger.startItems).not.toHaveBeenCalled()
  })
})

describe('describeInputItem', () => {
  it('hands the item to its source with the owner, the settings and the room it has', async () => {
    zendeskInput.describeItem.mockResolvedValue('{"ticket":{}}')

    expect(await describeInputItem(SCHEDULE, item(101, 1), 30_000)).toBe('{"ticket":{}}')
    expect(zendeskInput.describeItem).toHaveBeenCalledWith(item(101, 1), {
      userId: 7,
      settings: ZENDESK_SETTINGS,
      budget: 30_000,
    })
  })
})

describe('hasInputToReport', () => {
  it('reports a run that read an item or could not read one, and nothing else', () => {
    expect(hasInputToReport({ items: [item(101, 1)], notices: [], failedReads: 0 })).toBe(true)
    expect(hasInputToReport({ items: [], notices: [], failedReads: 2 })).toBe(true)
    expect(hasInputToReport({ items: [], notices: [], failedReads: 0 })).toBe(false)
  })
})
